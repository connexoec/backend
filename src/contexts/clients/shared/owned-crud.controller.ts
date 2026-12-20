import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  MethodNotAllowedException,
  Param,
  Patch,
  Post,
  Query,
  type Type,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import type { OwnedCrud } from './owned-crud.js';
import { parseOwnerListQuery } from './owner-list-query.js';

export type CrudOperation = 'list' | 'create' | 'update' | 'remove';

export interface OwnedCrudControllerOptions {
  /** Ruta base, p. ej. 'clients/ecom/staff'. */
  path: string;
  /** Clase del OwnedCrud de la tabla (proveedor inyectable). */
  crud: Type<OwnedCrud<any>>;
  /** Operaciones que permitía la política RLS del dueño. */
  operations?: readonly CrudOperation[];
  /** Acepta un arreglo en el POST (`.insert([...])` de PostgREST). */
  bulkCreate?: boolean;
}

const ALL: readonly CrudOperation[] = ['list', 'create', 'update', 'remove'];
const idParam = z.uuid();

/**
 * Fábrica de controllers CRUD del dueño (patrón mixin de Nest). Evita repetir
 * los mismos cuatro endpoints en cada tabla de cada vertical.
 */
export function OwnedCrudController(
  options: OwnedCrudControllerOptions,
): Type<unknown> {
  const allowed = new Set(options.operations ?? ALL);

  const assert = (op: CrudOperation) => {
    if (!allowed.has(op)) throw new MethodNotAllowedException();
  };

  @ClientsAuth()
  @Controller(options.path)
  class OwnedCrudRoutes {
    constructor(@Inject(options.crud) readonly crud: OwnedCrud<any>) {}

    @Get()
    list(
      @CurrentUser() user: ClientsPrincipal,
      @Query() query: Record<string, string>,
    ) {
      assert('list');
      const q = parseOwnerListQuery(
        this.crud.table,
        this.crud.columns,
        this.crud.ownerColumn,
        query,
      );
      return this.crud.list(user.sub, q.where, {
        orderBy: q.orderBy,
        take: q.take,
        skip: q.skip,
      });
    }

    @Post()
    async create(@CurrentUser() user: ClientsPrincipal, @Body() body: unknown) {
      assert('create');
      if (options.bulkCreate && Array.isArray(body)) {
        const rows = body.map((item) => this.parse(item));
        const created: unknown[] = [];
        for (const row of rows)
          created.push(await this.crud.create(user.sub, row));
        return created;
      }
      return this.crud.create(user.sub, this.parse(body));
    }

    @Patch(':id')
    update(
      @CurrentUser() user: ClientsPrincipal,
      @Param('id', { schema: idParam }) id: string,
      @Body() body: unknown,
    ) {
      assert('update');
      return this.crud.update(user.sub, id, this.parse(body));
    }

    @Delete(':id')
    @HttpCode(204)
    async remove(
      @CurrentUser() user: ClientsPrincipal,
      @Param('id', { schema: idParam }) id: string,
    ) {
      assert('remove');
      await this.crud.remove(user.sub, id);
    }

    /** Valida con las columnas reales de la tabla (400 con el mensaje de PostgREST). */
    private parse(body: unknown): Record<string, unknown> {
      return this.crud.parseChanges(body);
    }
  }

  Object.defineProperty(OwnedCrudRoutes, 'name', {
    value: `${options.path.replace(/[^a-zA-Z]/g, '_')}_Controller`,
  });
  return OwnedCrudRoutes;
}
