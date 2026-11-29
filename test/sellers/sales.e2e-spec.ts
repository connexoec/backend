import {
  createSellersApp,
  insertProfile,
  masterToken,
  resetSellersDb,
  type SellersTestContext,
} from '../support/sellers.js';

describe('Sellers · ventas (e2e)', () => {
  let ctx: SellersTestContext;
  let token: string;
  let adminId: string;
  let distId: string;
  let sellerId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ctx = await createSellersApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetSellersDb(ctx.db);
    token = await masterToken(ctx);
    adminId = (
      await ctx.db.profile.findFirstOrThrow({ where: { role: 'SUPER_ADMIN' } })
    ).id;
    distId = await insertProfile(ctx.db, {
      email: 'dist@connexo.ec',
      role: 'DISTRIBUTOR',
      full_name: 'Dist',
      tier: 'D2',
    });
    sellerId = await insertProfile(ctx.db, {
      email: 'vend@connexo.ec',
      full_name: 'Vendedora',
      parent_id: distId,
    });
  });

  const wallet = async (id: string) =>
    Number(
      (await ctx.db.profile.findUniqueOrThrow({ where: { id } }))
        .wallet_balance,
    );

  it('registerSale: comisión, override del distribuidor y avisos con los textos del trigger', async () => {
    const res = await ctx
      .http()
      .post('/sellers/sales')
      .set(auth())
      .send({
        userId: sellerId,
        planKey: 'ULTRA',
        billingCycle: 'annually',
        sedeId: 'sede-ve-1',
        customer: {
          name: 'Cliente Uno',
          phone: '0999',
          email: '',
          notes: 'nota',
        },
      })
      .expect(201);

    expect(res.body).toMatchObject({
      seller_id: sellerId,
      plan_type: 'ULTRA ANUAL',
      amount: 197,
      customer_email: null,
      customer_notes: 'nota',
      sede_id: 'sede-ve-1',
      profile_type: 'ESTANDAR',
      status: 'COMPLETED',
    });
    expect(res.body.commission_earned).toBeCloseTo(13.79);
    expect(await wallet(sellerId)).toBeCloseTo(13.79);
    expect(await wallet(distId)).toBeCloseTo(197 * 0.15);

    const notifications = await ctx.db.notification.findMany({
      orderBy: { user_id: 'asc' },
    });
    expect(notifications.map((n) => n.user_id).sort()).toEqual(
      [adminId, distId].sort(),
    );
    for (const n of notifications) {
      expect(n).toMatchObject({
        type: 'sale',
        title: '💰 Venta de Vendedora',
        body: 'ULTRA ANUAL · $197.00 · Cliente: Cliente Uno',
        url: '?tab=history',
        data: { sale_id: res.body.id, seller_id: sellerId },
      });
    }
  });

  it('getSales / countSales / getSalesForTeam / countSalesForTeam', async () => {
    const register = (userId: string) =>
      ctx
        .http()
        .post('/sellers/sales')
        .set(auth())
        .send({
          userId,
          planKey: 'PRO',
          billingCycle: 'monthly',
          customer: { name: 'x' },
        })
        .expect(201);
    await register(sellerId);
    await register(sellerId);
    await register(distId);

    const mine = await ctx
      .http()
      .get('/sellers/sales')
      .query({ sellerId })
      .set(auth())
      .expect(200);
    expect(mine.body).toHaveLength(2);
    expect(
      new Date(mine.body[0].created_at) >= new Date(mine.body[1].created_at),
    ).toBe(true);

    const count = await ctx
      .http()
      .get('/sellers/sales/count')
      .query({ sellerId })
      .set(auth());
    expect(count.body).toEqual({ count: 2 });

    const future = new Date(Date.now() + 60_000).toISOString();
    const none = await ctx
      .http()
      .get('/sellers/sales')
      .query({ sellerId, desde: future })
      .set(auth());
    expect(none.body).toEqual([]);

    const team = await ctx
      .http()
      .get('/sellers/sales/team')
      .query({ userId: distId, role: 'DISTRIBUTOR' })
      .set(auth());
    expect(team.body).toHaveLength(3);

    const all = await ctx
      .http()
      .get('/sellers/sales/team/count')
      .query({ userId: adminId, role: 'SUPER_ADMIN' })
      .set(auth());
    expect(all.body).toEqual({ count: 3 });
  });

  it('updateSale y deleteSale (revierte la billetera de quien borra, sin bajar de 0)', async () => {
    const created = await ctx
      .http()
      .post('/sellers/sales')
      .set(auth())
      .send({ userId: sellerId, planKey: 'PRO', customer: { name: 'x' } })
      .expect(201);

    const updated = await ctx
      .http()
      .patch(`/sellers/sales/${created.body.id}`)
      .set(auth())
      .send({ customer_name: 'Nuevo' })
      .expect(200);
    expect(updated.body.customer_name).toBe('Nuevo');

    await ctx
      .http()
      .patch(`/sellers/sales/${created.body.id}`)
      .set(auth())
      .send({ columna_inexistente: 1 })
      .expect(400);

    await ctx
      .http()
      .delete(`/sellers/sales/${created.body.id}`)
      .query({ userId: sellerId })
      .set(auth())
      .expect(200);
    expect(await wallet(sellerId)).toBe(0);
    expect(await ctx.db.sale.count()).toBe(0);

    await ctx
      .http()
      .delete(`/sellers/sales/${created.body.id}`)
      .query({ userId: sellerId })
      .set(auth())
      .expect(404);
  });

  it('getMetrics', async () => {
    const res = await ctx
      .http()
      .get(`/sellers/profiles/${distId}/metrics`)
      .set(auth())
      .expect(200);
    expect(res.body).toMatchObject({
      level: 'DISTRIBUIDOR 2',
      rate: 0.15,
      annualSalesGoal: 50,
    });
  });
});
