import { Prisma } from '../../../generated/prisma-clients/client.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Líneas válidas de `books_orders.items`: { title_id (uuid), qty ≥ 0 }. */
export function orderLines(
  items: Prisma.JsonValue,
): { titleId: string; qty: number }[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const titleId = typeof item.title_id === 'string' ? item.title_id : '';
    if (!UUID.test(titleId)) return [];
    const raw = item.qty;
    const qty =
      raw === undefined || raw === null || raw === ''
        ? 0
        : Math.trunc(Number(raw));
    return [{ titleId, qty: Math.max(Number.isFinite(qty) ? qty : 0, 0) }];
  });
}

/** `to_char(x, 'FM999990.00')` */
export const money = (x: Prisma.Decimal | number) =>
  new Prisma.Decimal(x).toFixed(2);
