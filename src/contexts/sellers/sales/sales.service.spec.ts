import { NotFoundException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import {
  FixedClock,
  InMemoryProfilesRepository,
  InMemorySalesRepository,
  profile,
  sale,
} from '../testing/in-memory.js';
import { MetricsService } from './metrics.service.js';
import { SalesService } from './sales.service.js';

/** Paridad con dataService.registerSale / deleteSale. */
describe('SalesService', () => {
  const clock = new FixedClock(new Date(2026, 10, 15, 12));
  let profiles: InMemoryProfilesRepository;
  let sales: InMemorySalesRepository;
  let events: { emitAsync: ReturnType<typeof vi.fn> };
  let service: SalesService;

  beforeEach(() => {
    profiles = new InMemoryProfilesRepository();
    sales = new InMemorySalesRepository(clock);
    events = { emitAsync: vi.fn(async () => []) };
    const metrics = new MetricsService(sales, profiles, clock);
    service = new SalesService(
      sales,
      profiles,
      clock,
      metrics,
      events as unknown as EventEmitter2,
    );
  });

  const customer = { name: 'Cliente', phone: '099' };

  it('vendedor certificado: comisión 7 %, notas de cobro mensual y billetera', async () => {
    const seller = profile();
    profiles.add(seller);

    const result = await service.register({
      userId: seller.id,
      planKey: 'PRO',
      billingCycle: 'monthly',
      customer,
    });

    expect(result).toMatchObject({
      seller_id: seller.id,
      plan_type: 'PRO MENSUAL',
      amount: 9,
      customer_notes: '[COBRO MENSUAL: DÍA 15 DE CADA MES]',
      status: 'COMPLETED',
      sede_id: 'sede-ec-1',
      profile_type: 'ESTANDAR',
    });
    expect(result.commission_earned).toBeCloseTo(0.63);
    expect(profiles.get(seller.id)!.wallet_balance).toBeCloseTo(0.63);
    expect(events.emitAsync).toHaveBeenCalledWith('sellers.sale.created', {
      sale: result,
    });
  });

  it('sin certificación no hay comisión ni cambio de billetera', async () => {
    const seller = profile({ is_certified: false });
    profiles.add(seller);
    const result = await service.register({
      userId: seller.id,
      planKey: 'ULTRA',
      customer,
    });
    expect(result).toMatchObject({
      plan_type: 'ULTRA ANUAL',
      amount: 179,
      commission_earned: 0,
    });
    expect(profiles.get(seller.id)!.wallet_balance).toBe(0);
  });

  it('distribuidor padre certificado gana precio × su tasa (override)', async () => {
    const dist = profile({ role: 'DISTRIBUTOR', tier: 'D2' });
    const seller = profile({ parent_id: dist.id });
    profiles.add(dist, seller);

    await service.register({ userId: seller.id, planKey: 'ULTRA', customer });

    expect(profiles.get(seller.id)!.wallet_balance).toBeCloseTo(179 * 0.07);
    expect(profiles.get(dist.id)!.wallet_balance).toBeCloseTo(179 * 0.15);
  });

  it('padre no certificado o vendedor no gana override', async () => {
    const dist = profile({ role: 'DISTRIBUTOR', is_certified: false });
    const seller = profile({ parent_id: dist.id });
    profiles.add(dist, seller);
    await service.register({ userId: seller.id, planKey: 'PRO', customer });
    expect(profiles.get(dist.id)!.wallet_balance).toBe(0);
  });

  it('CONNECTA: prueba gratuita sin comisión', async () => {
    const seller = profile();
    profiles.add(seller);
    const result = await service.register({
      userId: seller.id,
      planKey: 'CONNECTA',
      customer: { ...customer, notes: 'demo' },
    });
    expect(result).toMatchObject({
      plan_type: 'CONNECTA 7 DIAS',
      amount: 0,
      commission_earned: 0,
      customer_notes: '[PRUEBA GRATUITA: 7 DÍAS] demo',
    });
  });

  it('vendedor inexistente → 404', async () => {
    await expect(
      service.register({ userId: 'x', planKey: 'PRO', customer }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deleteSale descuenta la comisión de quien borra sin bajar de 0', async () => {
    const owner = profile({ wallet_balance: 5 });
    profiles.add(owner);
    const s = sale({ seller_id: owner.id, commission_earned: 6.79 });
    sales.rows.push(s);

    await expect(service.delete(s.id, owner.id)).resolves.toBe(true);
    expect(sales.rows).toHaveLength(0);
    expect(profiles.get(owner.id)!.wallet_balance).toBe(0);
  });

  it('getSalesForTeam: super admin ve todo; distribuidor, lo suyo y de sus hijos', async () => {
    const dist = profile({ role: 'DISTRIBUTOR' });
    const child = profile({ parent_id: dist.id });
    const other = profile();
    profiles.add(dist, child, other);
    sales.rows.push(
      sale({ seller_id: dist.id }),
      sale({ seller_id: child.id }),
      sale({ seller_id: other.id }),
    );

    expect(await service.listForTeam(dist.id, 'DISTRIBUTOR')).toHaveLength(2);
    expect(await service.countForTeam(dist.id, 'SUPER_ADMIN')).toBe(3);
  });
});
