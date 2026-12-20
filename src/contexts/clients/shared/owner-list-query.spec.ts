import { BadRequestException } from '@nestjs/common';
import { MAX_ROWS, parseOwnerListQuery } from './owner-list-query.js';

const COLUMNS = [
  'id',
  'gym_profile_id',
  'status',
  'class_date',
  'created_at',
  'is_active',
];
const parse = (q: Record<string, unknown>) =>
  parseOwnerListQuery('gym_bookings', COLUMNS, 'gym_profile_id', q);

describe('parseOwnerListQuery', () => {
  it('traduce igualdad, IN, literales y fechas sueltas', () => {
    expect(
      parse({ status: 'a,b', is_active: 'true', class_date: '2027-01-10' })
        .where,
    ).toEqual({
      status: { in: ['a', 'b'] },
      is_active: true,
      class_date: new Date('2027-01-10T00:00:00.000Z'),
    });
  });

  it('combina operadores de rango sobre la misma columna', () => {
    expect(
      parse({
        'created_at.gte': '2027-01-01T00:00:00Z',
        'created_at.lte': '2027-02-01T00:00:00Z',
      }).where,
    ).toEqual({
      created_at: { gte: '2027-01-01T00:00:00Z', lte: '2027-02-01T00:00:00Z' },
    });
  });

  it('orden, límite (tope de PostgREST) y desplazamiento', () => {
    expect(
      parse({
        order: 'class_date.desc,created_at',
        limit: '5000',
        offset: '1000',
      }),
    ).toEqual({
      where: {},
      orderBy: [{ class_date: 'desc' }, { created_at: 'asc' }],
      take: MAX_ROWS,
      skip: 1000,
    });
  });

  it('ignora el dueño del query: siempre lo pone la sesión', () => {
    expect(parse({ gym_profile_id: 'otro' }).where).toEqual({});
  });

  it('rechaza columnas y operadores desconocidos con el mensaje de PostgREST', () => {
    expect(() => parse({ nope: '1' })).toThrow(
      new BadRequestException(
        "Could not find the 'nope' column of 'gym_bookings'",
      ),
    );
    expect(() => parse({ order: 'nope.asc' })).toThrow(BadRequestException);
    expect(() => parse({ 'status.like': 'x' })).toThrow(BadRequestException);
    expect(() => parse({ limit: '-1' })).toThrow(BadRequestException);
  });
});
