import {
  basePrice,
  commission,
  effectiveRate,
  planLabel,
  saleNotes,
} from './sale-pricing.js';

describe('sale-pricing (paridad con dataService.registerSale)', () => {
  it.each([
    ['PRO', 'monthly', 9],
    ['PRO', 'annually', 97],
    ['ULTRA', 'monthly', 17],
    ['ULTRA', 'annually', 179],
    ['CONNECTA', 'annually', 0],
    ['OTRO', 'monthly', 0],
  ] as const)('precio base %s %s = %d', (plan, cycle, price) => {
    expect(basePrice(plan, cycle)).toBe(price);
  });

  it('etiqueta del plan', () => {
    expect(planLabel('PRO', 'monthly')).toBe('PRO MENSUAL');
    expect(planLabel('ULTRA', 'annually')).toBe('ULTRA ANUAL');
    expect(planLabel('CONNECTA', 'monthly')).toBe('CONNECTA 7 DIAS');
  });

  describe('notas', () => {
    const day15 = new Date(2026, 10, 15, 10);

    it('CONNECTA antepone la prueba gratuita', () => {
      expect(saleNotes('CONNECTA', 'annually', null, day15)).toBe(
        '[PRUEBA GRATUITA: 7 DÍAS]',
      );
      expect(saleNotes('CONNECTA', 'monthly', 'hola', day15)).toBe(
        '[PRUEBA GRATUITA: 7 DÍAS] hola',
      );
    });

    it('mensual antepone el día de cobro', () => {
      expect(saleNotes('PRO', 'monthly', '', day15)).toBe(
        '[COBRO MENSUAL: DÍA 15 DE CADA MES]',
      );
      expect(saleNotes('PRO', 'monthly', 'x', day15)).toBe(
        '[COBRO MENSUAL: DÍA 15 DE CADA MES] x',
      );
    });

    it('anual deja la nota tal cual o null si está vacía', () => {
      expect(saleNotes('ULTRA', 'annually', 'nota', day15)).toBe('nota');
      expect(saleNotes('ULTRA', 'annually', '', day15)).toBeNull();
    });
  });

  describe('comisión', () => {
    it('certificado con tasa 0 usa el 7% de respaldo', () => {
      expect(effectiveRate(true, 0)).toBe(0.07);
      expect(commission('PRO', 97, true, 0)).toBeCloseTo(6.79);
    });

    it('usa la tasa calculada', () => {
      expect(commission('ULTRA', 197, true, 0.09)).toBeCloseTo(17.73);
    });

    it('sin certificación o CONNECTA no hay comisión', () => {
      expect(commission('PRO', 97, false, 0.07)).toBe(0);
      expect(commission('CONNECTA', 0, true, 0.07)).toBe(0);
    });
  });
});
