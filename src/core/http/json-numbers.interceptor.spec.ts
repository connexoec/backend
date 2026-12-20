import { Prisma } from '../../generated/prisma-clients/client.js';
import { toJsonNumbers } from './json-numbers.interceptor.js';

describe('toJsonNumbers', () => {
  it('convierte Decimal y bigint en número, en profundidad', () => {
    const date = new Date('2026-01-01T00:00:00Z');
    expect(
      toJsonNumbers({
        price: new Prisma.Decimal('9.50'),
        id: 7n,
        items: [{ qty: new Prisma.Decimal(2) }],
        at: date,
        name: 'x',
        nothing: null,
      }),
    ).toEqual({
      price: 9.5,
      id: 7,
      items: [{ qty: 2 }],
      at: date,
      name: 'x',
      nothing: null,
    });
  });

  it('las columnas date salen como YYYY-MM-DD; los timestamps quedan como Date', () => {
    const created = new Date('2026-11-29T15:00:00Z');
    expect(
      toJsonNumbers({
        reservation_date: new Date('2026-11-29T00:00:00Z'),
        created_at: created,
      }),
    ).toEqual({ reservation_date: '2026-11-29', created_at: created });
  });
});
