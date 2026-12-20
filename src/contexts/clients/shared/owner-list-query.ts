import { BadRequestException } from '@nestjs/common';
import { DATE_ONLY_FIELDS } from '../../../core/http/date-only-fields.js';

/** Máximo de filas por página, como `max-rows` de PostgREST. */
export const MAX_ROWS = 1000;

const OPERATORS = ['gte', 'lte', 'gt', 'lt', 'neq'] as const;
type Operator = (typeof OPERATORS)[number];
const PRISMA_OP: Record<Operator, string> = {
  gte: 'gte',
  lte: 'lte',
  gt: 'gt',
  lt: 'lt',
  neq: 'not',
};
const RESERVED = new Set(['order', 'limit', 'offset']);

export interface OwnerListQuery {
  where: Record<string, unknown>;
  orderBy?: Record<string, 'asc' | 'desc'>[];
  take: number;
  skip?: number;
}

function scalar(column: string, raw: string): unknown {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (DATE_ONLY_FIELDS.has(column) && /^\d{4}-\d{2}-\d{2}$/.test(raw))
    return new Date(`${raw}T00:00:00.000Z`);
  return raw;
}

const unknownColumn = (table: string, column: string) =>
  new BadRequestException(
    `Could not find the '${column}' column of '${table}'`,
  );

const nonNegativeInt = (
  raw: string | undefined,
  name: string,
): number | undefined => {
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0)
    throw new BadRequestException(`${name} must be a non-negative integer`);
  return n;
};

/**
 * Traduce la consulta de un listado del dueño (equivalente acotado a
 * `.eq / .in / .gte / .lte / .order / .range` de supabase-js):
 *
 * - `?col=v` igualdad; `?col=a,b` IN; `true`/`false`/`null` literales.
 * - `?col.gte=v`, `.lte`, `.gt`, `.lt`, `.neq`.
 * - `?order=col.asc,otra.desc` (sin sufijo = asc).
 * - `?limit=n&offset=m` (máximo {@link MAX_ROWS}).
 *
 * Solo admite columnas reales de la tabla: el dueño se impone aparte.
 */
export function parseOwnerListQuery(
  table: string,
  columns: readonly string[],
  ownerColumn: string,
  query: Record<string, unknown>,
): OwnerListQuery {
  const known = new Set(columns);
  const where: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(query)) {
    if (RESERVED.has(key) || typeof value !== 'string') continue;
    const [column, op] = key.split('.', 2) as [string, string | undefined];
    if (!known.has(column)) throw unknownColumn(table, column);
    if (column === ownerColumn) continue; // siempre el de la sesión
    if (op === undefined) {
      where[column] = value.includes(',')
        ? { in: value.split(',').map((v) => scalar(column, v)) }
        : scalar(column, value);
      continue;
    }
    if (!(OPERATORS as readonly string[]).includes(op))
      throw new BadRequestException(`Unsupported operator '${op}'`);
    const current = where[column];
    const filter =
      current && typeof current === 'object' && !(current instanceof Date)
        ? current
        : {};
    where[column] = {
      ...filter,
      [PRISMA_OP[op as Operator]]: scalar(column, value),
    };
  }

  let orderBy: Record<string, 'asc' | 'desc'>[] | undefined;
  if (typeof query.order === 'string' && query.order) {
    orderBy = query.order.split(',').map((part) => {
      const [column, dir = 'asc'] = part.split('.');
      if (!known.has(column)) throw unknownColumn(table, column);
      if (dir !== 'asc' && dir !== 'desc')
        throw new BadRequestException(`Invalid order direction '${dir}'`);
      return { [column]: dir };
    });
  }

  const limit = nonNegativeInt(query.limit as string | undefined, 'limit');
  const skip = nonNegativeInt(query.offset as string | undefined, 'offset');
  return {
    where,
    orderBy,
    take: Math.min(limit ?? MAX_ROWS, MAX_ROWS),
    ...(skip && { skip }),
  };
}
