import { equalsIgnoreCase } from './equals-ignore-case.js';

describe('equalsIgnoreCase', () => {
  it('escapa los comodines de ILIKE', () => {
    expect(equalsIgnoreCase('%_a\\b')).toEqual({
      equals: '\\%\\_a\\\\b',
      mode: 'insensitive',
    });
  });

  it('deja intactos los valores normales', () => {
    expect(equalsIgnoreCase('Ana@X.ec').equals).toBe('Ana@X.ec');
  });
});
