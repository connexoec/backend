import { readFileSync } from 'node:fs';
import {
  DATE_ONLY_FIELDS,
  formatDateOnly,
  parseDateOnlyInputs,
} from './date-only-fields.js';

describe('DATE_ONLY_FIELDS', () => {
  it('coincide con las columnas @db.Date de clients y ninguna choca con un timestamp', () => {
    const schema = readFileSync('prisma/clients/schema.prisma', 'utf8');
    const dates = new Set<string>();
    const timestamps = new Set<string>();
    for (const line of schema.split('\n')) {
      const m = /^\s+(\w+)\s+DateTime\??\s*(.*)$/.exec(line);
      if (!m) continue;
      (m[2].includes('@db.Date') ? dates : timestamps).add(m[1]);
    }
    expect([...DATE_ONLY_FIELDS].sort()).toEqual([...dates].sort());
    expect([...dates].filter((d) => timestamps.has(d))).toEqual([]);
  });

  it('formatea y parsea', () => {
    expect(formatDateOnly(new Date('2026-11-29T00:00:00Z'))).toBe('2026-11-29');
    expect(
      parseDateOnlyInputs({
        reservation_date: '2026-11-29',
        created_at: '2026-11-29',
        x: 1,
      }),
    ).toEqual({
      reservation_date: new Date('2026-11-29T00:00:00.000Z'),
      created_at: '2026-11-29',
      x: 1,
    });
  });
});
