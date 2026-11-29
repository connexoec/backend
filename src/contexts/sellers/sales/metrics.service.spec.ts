import {
  FixedClock,
  InMemoryProfilesRepository,
  InMemorySalesRepository,
  profile,
  sale,
} from '../testing/in-memory.js';
import { MetricsService, withGoal } from './metrics.service.js';

/** Paridad con calcMetrics de sellers/src/services/dataService.js. */
describe('MetricsService', () => {
  // 20 de noviembre de 2026, 10:00 en Ecuador (TZ del proceso de test).
  const clock = new FixedClock(new Date(2026, 10, 20, 10));
  const thisMonth = (day: number) => new Date(2026, 10, day, 9);
  const lastMonth = new Date(2026, 9, 15);

  let profiles: InMemoryProfilesRepository;
  let sales: InMemorySalesRepository;
  let metrics: MetricsService;

  beforeEach(() => {
    profiles = new InMemoryProfilesRepository();
    sales = new InMemorySalesRepository();
    metrics = new MetricsService(sales, profiles, clock);
  });

  const addSales = (
    sellerId: string,
    n: number,
    plan = 'PRO MENSUAL',
    created_at = thisMonth(5),
  ) => {
    for (let i = 0; i < n; i++)
      sales.rows.push(
        sale({ seller_id: sellerId, plan_type: plan, created_at }),
      );
  };

  it('no certificado: BLOQUEADO sin meta', async () => {
    const p = profile({ is_certified: false });
    expect(await metrics.calculate(p)).toEqual({
      rate: 0,
      base: 0,
      level: 'BLOQUEADO',
      annualSalesCount: 0,
      baseUnlocked: false,
    });
  });

  describe('vendedor automático', () => {
    it('menos de 50 ventas del mes → VENDEDOR PRO 7 %', async () => {
      const p = profile();
      addSales(p.id, 49);
      addSales(p.id, 30, 'PRO MENSUAL', lastMonth); // meses anteriores no cuentan
      const m = await metrics.calculate(p);
      expect(m).toMatchObject({
        rate: 0.07,
        base: 250,
        level: 'VENDEDOR PRO',
        salesCount: 49,
      });
    });

    it('50 ventas → VENDEDOR ULTRA 9 %, meta anual 13', async () => {
      const p = profile();
      addSales(p.id, 37);
      addSales(p.id, 13, 'ULTRA ANUAL');
      const m = await metrics.calculate(p);
      expect(m).toMatchObject({
        rate: 0.09,
        level: 'VENDEDOR ULTRA',
        salesCount: 50,
        annualSalesCount: 13,
        annualSalesGoal: 13,
        baseUnlocked: true,
      });
    });

    it('el conteo del nivel arranca en tier_start_date si es de este mes', async () => {
      const p = profile({ tier_start_date: thisMonth(10) });
      addSales(p.id, 10, 'PRO MENSUAL', thisMonth(5));
      addSales(p.id, 2, 'PRO MENSUAL', thisMonth(12));
      expect((await metrics.calculate(p)).salesCount).toBe(2);
    });
  });

  describe('nivel manual', () => {
    it('vendedor con tier PRO y 31+ ventas devuelve VENDEDOR PRO con su conteo', async () => {
      const p = profile({ tier: 'PRO' });
      addSales(p.id, 31);
      expect(await metrics.calculate(p)).toMatchObject({
        level: 'VENDEDOR PRO',
        salesCount: 31,
      });
    });

    it('vendedor con tier ULTRA y pocas ventas usa la tasa manual y salesCount 0', async () => {
      const p = profile({ tier: 'ULTRA' });
      addSales(p.id, 3, 'PRO ANUAL');
      expect(await metrics.calculate(p)).toMatchObject({
        rate: 0.09,
        base: 350,
        level: 'VENDEDOR ULTRA',
        salesCount: 0,
        annualSalesCount: 3,
      });
    });

    it('distribuidor D2 cuenta las ventas anuales del equipo', async () => {
      const d = profile({ role: 'DISTRIBUTOR', tier: 'D2' });
      const child = profile({ parent_id: d.id });
      profiles.add(d, child);
      addSales(child.id, 50, 'PRO ANUAL');
      expect(await metrics.calculate(d)).toMatchObject({
        rate: 0.15,
        level: 'DISTRIBUIDOR 2',
        annualSalesCount: 50,
        annualSalesGoal: 50,
        baseUnlocked: true,
      });
    });
  });

  describe('distribuidor automático', () => {
    it.each([
      [199, 'DISTRIBUIDOR 1', 0.12],
      [200, 'DISTRIBUIDOR 2', 0.15],
      [300, 'DISTRIBUIDOR 3', 0.18],
    ])('%d ventas del equipo → %s', async (n, level, rate) => {
      const d = profile({ role: 'DISTRIBUTOR' });
      const child = profile({ parent_id: d.id });
      profiles.add(d, child);
      addSales(child.id, n);
      expect(await metrics.calculate(d)).toMatchObject({
        level,
        rate,
        salesCount: n,
      });
    });
  });

  it('super admin: la meta por defecto deja baseUnlocked en false (como el original)', async () => {
    const m = await metrics.calculate(profile({ role: 'SUPER_ADMIN' }));
    expect(m).toMatchObject({
      level: 'SUPER ADMIN',
      annualSalesGoal: 8,
      baseUnlocked: false,
    });
  });

  it('withGoal asigna la meta por nivel', () => {
    const goal = (level: string) =>
      withGoal({ rate: 0, base: 0, level, annualSalesCount: 0 })
        .annualSalesGoal;
    expect(goal('VENDEDOR PRO')).toBe(8);
    expect(goal('VENDEDOR ULTRA')).toBe(13);
    expect(goal('DISTRIBUIDOR 1')).toBe(25);
    expect(goal('DISTRIBUIDOR 2')).toBe(50);
    expect(goal('DISTRIBUIDOR 3')).toBe(75);
  });
});
