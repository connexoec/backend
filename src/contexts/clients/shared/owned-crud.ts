import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { z } from 'zod';
import { parseDateOnlyInputs } from '../../../core/http/date-only-fields.js';
import { ClientsEvents } from './clients.events.js';
import type { RowChangedEvent } from './row-changed.event.js';

type Row = Record<string, unknown> & { id: unknown };

/** Lo mínimo que usamos de un delegate de Prisma (`db.link`, `db.lead`…). */
export interface CrudDelegate {
  findMany(args: object): Promise<unknown[]>;
  create(args: object): Promise<unknown>;
  updateManyAndReturn(args: object): Promise<unknown[]>;
  findFirst(args: object): Promise<unknown>;
  deleteMany(args: object): Promise<{ count: number }>;
}

export interface OwnedCrudOptions {
  /** Nombre real de la tabla (para eventos y mensajes). */
  table: string;
  /** Columna que identifica al dueño (`userId`, `seller_id`, `gym_profile_id`…). */
  ownerColumn: string;
  /** Columnas escalares de la tabla (Prisma.<Model>ScalarFieldEnum). */
  columns: readonly string[];
  /** Orden del listado, si el frontend lo pedía. */
  orderBy?: Record<string, 'asc' | 'desc'>[];
}

/** Columnas que el dueño puede escribir: todas menos `id` y la del dueño. */
export function writableColumns(
  options: Pick<OwnedCrudOptions, 'columns' | 'ownerColumn'>,
) {
  return options.columns.filter((c) => c !== 'id' && c !== options.ownerColumn);
}

/**
 * Esquema Zod del cuerpo de alta/edición: solo columnas reales y escribibles
 * (el tipo de cada valor lo valida Prisma). Mismo mensaje que PostgREST.
 */
export function ownedChangesSchema(
  options: Pick<OwnedCrudOptions, 'table' | 'columns' | 'ownerColumn'>,
) {
  // La columna del dueño se acepta (el frontend la manda); su valor se valida contra la sesión.
  const writable = new Set([...writableColumns(options), options.ownerColumn]);
  return z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
    for (const key of Object.keys(value)) {
      if (!writable.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `Could not find the '${key}' column of '${options.table}'`,
          path: [key],
        });
      }
    }
  });
}

/**
 * CRUD de una tabla cuyo acceso era "solo el dueño" en las políticas RLS
 * (`auth.uid() = <ownerColumn>`): el dueño se toma siempre de la sesión y nunca
 * del cuerpo. Cada escritura emite RowChanged (tiempo real).
 */
export class OwnedCrud<T extends Row> {
  private readonly writable: Set<string>;
  private readonly changes: ReturnType<typeof ownedChangesSchema>;

  constructor(
    private readonly delegate: CrudDelegate,
    private readonly events: EventEmitter2,
    private readonly options: OwnedCrudOptions,
  ) {
    this.writable = new Set(writableColumns(options));
    this.changes = ownedChangesSchema(options);
  }

  list(
    ownerId: string,
    where: Record<string, unknown> = {},
    options: {
      orderBy?: Record<string, 'asc' | 'desc'>[];
      take?: number;
      skip?: number;
    } = {},
  ): Promise<T[]> {
    const orderBy = options.orderBy ?? this.options.orderBy;
    return this.delegate.findMany({
      where: { ...where, [this.options.ownerColumn]: ownerId },
      ...(orderBy && { orderBy }),
      ...(options.take && { take: options.take }),
      ...(options.skip && { skip: options.skip }),
    }) as Promise<T[]>;
  }

  /** Nombre de la tabla en Postgres (mensajes de error estilo PostgREST). */
  get table(): string {
    return this.options.table;
  }

  /** Columna del dueño (`auth.uid() = <columna>`). */
  get ownerColumn(): string {
    return this.options.ownerColumn;
  }

  /** Columnas reales de la tabla. */
  get columns(): readonly string[] {
    return this.options.columns;
  }

  findOwned(ownerId: string, id: string): Promise<T | null> {
    return this.delegate.findFirst({
      where: { id, [this.options.ownerColumn]: ownerId },
    }) as Promise<T | null>;
  }

  async create(ownerId: string, data: Record<string, unknown>): Promise<T> {
    this.assertOwner(ownerId, data);
    const values = await this.beforeCreate(ownerId, {
      ...this.pick(data),
      [this.options.ownerColumn]: ownerId,
    });
    const row = (await this.delegate.create({ data: values })) as T;
    await this.created(row);
    return row;
  }

  /**
   * Efectos de una fila nueva (tiempo real + afterCreate). Lo usan también las
   * RPC públicas que insertan por su cuenta, igual que un trigger AFTER INSERT.
   */
  async created(row: T): Promise<void> {
    await this.emit('INSERT', row);
    await this.afterCreate(row);
  }

  /** Valida un cuerpo de alta/edición contra las columnas de la tabla (400 si no). */
  parseChanges(body: unknown): Record<string, unknown> {
    const result = this.changes.safeParse(body ?? {});
    if (!result.success) {
      throw new BadRequestException(result.error.issues.map((i) => i.message));
    }
    return result.data;
  }

  /** Efectos de un alta (antes, triggers AFTER INSERT como tg_notify_*). */
  protected async afterCreate(_row: T): Promise<void> {}

  /** Triggers BEFORE INSERT: validan o completan los valores del alta. */
  protected beforeCreate(
    _ownerId: string,
    values: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return Promise.resolve(values);
  }

  /** Triggers BEFORE UPDATE: reciben la fila actual y los cambios. */
  protected beforeUpdate(
    _old: T,
    changes: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return Promise.resolve(changes);
  }

  /** Triggers BEFORE DELETE. */
  protected beforeRemove(_row: T): Promise<void> {
    return Promise.resolve();
  }

  /** Triggers AFTER UPDATE: devuelven la fila final. */
  protected afterUpdate(row: T, _old: T): Promise<T> {
    return Promise.resolve(row);
  }

  /** Actualiza solo si la fila es del dueño; 404 si no existe o es ajena. */
  async update(
    ownerId: string,
    id: string,
    changes: Record<string, unknown>,
  ): Promise<T> {
    this.assertOwner(ownerId, changes);
    const old = await this.findOwned(ownerId, id);
    if (!old)
      throw new NotFoundException(
        `No existe ese registro en ${this.options.table}`,
      );
    const values = await this.beforeUpdate(old, this.pick(changes));
    const rows = (await this.delegate.updateManyAndReturn({
      where: { id, [this.options.ownerColumn]: ownerId },
      data: values,
    })) as T[];
    if (!rows[0])
      throw new NotFoundException(
        `No existe ese registro en ${this.options.table}`,
      );
    await this.emit('UPDATE', rows[0], old);
    return this.afterUpdate(rows[0], old);
  }

  /** Borra solo si es del dueño. Como PostgREST, no falla si no había nada. */
  async remove(ownerId: string, id: string): Promise<void> {
    const where = { id, [this.options.ownerColumn]: ownerId };
    const row = (await this.delegate.findFirst({ where })) as T | null;
    if (!row) return;
    await this.beforeRemove(row);
    await this.delegate.deleteMany({ where });
    await this.emit('DELETE', row, { id: row.id } as Partial<T>);
  }

  emit(type: RowChangedEvent['type'], row: T, old?: Partial<T>) {
    return this.events.emitAsync(ClientsEvents.RowChanged, {
      table: this.options.table,
      type,
      row,
      old,
    } satisfies RowChangedEvent<T>);
  }

  /** WITH CHECK de la política RLS: la fila tiene que quedar a nombre del dueño. */
  private assertOwner(ownerId: string, data: Record<string, unknown>) {
    const value = data[this.options.ownerColumn];
    if (value !== undefined && value !== ownerId) {
      throw new ForbiddenException(
        `new row violates row-level security policy for table "${this.options.table}"`,
      );
    }
  }

  private pick(data: Record<string, unknown>) {
    return parseDateOnlyInputs(
      Object.fromEntries(
        Object.entries(data).filter(([k]) => this.writable.has(k)),
      ),
    );
  }
}
