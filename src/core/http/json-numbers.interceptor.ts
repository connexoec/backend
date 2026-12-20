import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { DATE_ONLY_FIELDS, formatDateOnly } from './date-only-fields.js';

interface DecimalLike {
  toNumber(): number;
  isFinite(): boolean;
}

const isDecimal = (value: object): value is DecimalLike =>
  typeof (value as DecimalLike).toNumber === 'function' &&
  typeof (value as DecimalLike).isFinite === 'function';

/**
 * Deja las respuestas como las serializaba PostgREST: `numeric` (Prisma.Decimal)
 * y `bigint` como números, y las columnas `date` como "YYYY-MM-DD".
 */
export function toJsonNumbers(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value !== 'object') return value;
  if (value instanceof Date || Buffer.isBuffer(value)) return value;
  if (isDecimal(value)) return value.toNumber();
  if (Array.isArray(value)) return value.map(toJsonNumbers);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] =
      v instanceof Date && DATE_ONLY_FIELDS.has(k)
        ? formatDateOnly(v)
        : toJsonNumbers(v);
  }
  return out;
}

@Injectable()
export class JsonNumbersInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next
      .handle()
      .pipe(
        map((data: unknown) =>
          data instanceof StreamableFile ? data : toJsonNumbers(data),
        ),
      );
  }
}
