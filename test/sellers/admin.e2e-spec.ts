import {
  createSellersApp,
  insertProfile,
  loginToken,
  masterToken,
  resetSellersDb,
  type SellersTestContext,
} from '../support/sellers.js';

describe('Sellers · sedes, academia y administración (e2e)', () => {
  let ctx: SellersTestContext;
  let token: string;
  let adminId: string;
  const auth = (t = token) => ({ Authorization: `Bearer ${t}` });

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
  });

  it('sedes: alta, orden por nombre y solo el master elimina', async () => {
    await ctx
      .http()
      .post('/sellers/sedes')
      .set(auth())
      .send({ nombre_sede: 'Sede Quito', pais: 'Ecuador' })
      .expect(201);
    const caracas = await ctx
      .http()
      .post('/sellers/sedes')
      .set(auth())
      .send({ nombre_sede: 'Sede Caracas', pais: 'Venezuela' })
      .expect(201);
    expect(caracas.body.id).toMatch(/^sede-/);

    const list = await ctx.http().get('/sellers/sedes').set(auth());
    expect(
      list.body.map((s: { nombre_sede: string }) => s.nombre_sede),
    ).toEqual(['Sede Caracas', 'Sede Quito']);

    await insertProfile(ctx.db, {
      email: 'otro@connexo.ec',
      role: 'SUPER_ADMIN',
    });
    const other = await loginToken(ctx, 'otro@connexo.ec');
    const denied = await ctx
      .http()
      .delete(`/sellers/sedes/${caracas.body.id}`)
      .set(auth(other));
    expect(denied.status).toBe(403);
    expect(denied.body.message).toBe(
      'Validación de Seguridad: Solo el Master Admin posee privilegios para eliminar sedes.',
    );

    await ctx
      .http()
      .delete(`/sellers/sedes/${caracas.body.id}`)
      .set(auth())
      .expect(200);
    expect(await ctx.db.sede.count()).toBe(1);
  });

  it('academia: upsert y lectura', async () => {
    const courses = [
      { id: '1', title: 'A', type: 'video', questions: [{ q: 1 }] },
    ];
    await ctx
      .http()
      .put('/sellers/academy/courses')
      .set(auth())
      .send(courses)
      .expect(200);
    await ctx
      .http()
      .put('/sellers/academy/courses')
      .set(auth())
      .send([{ id: '1', title: 'B' }])
      .expect(200);
    const list = await ctx
      .http()
      .get('/sellers/academy/courses')
      .set(auth())
      .expect(200);
    expect(list.body).toEqual([
      expect.objectContaining({ id: '1', title: 'B', questions: [{ q: 1 }] }),
    ]);
  });

  it('seedCompleteScenario: mismos volúmenes y billeteras que el original, sin avisos', async () => {
    const res = await ctx
      .http()
      .post('/sellers/admin/seed-scenario')
      .set(auth())
      .send({ adminId })
      .expect(201);
    expect(Object.keys(res.body)).toEqual([
      'vendedor1',
      'vendedor2',
      'distribuidor1',
      'distribuidor2',
      'distribuidor3',
    ]);

    // master + v1 + v2 + D1(1+3) + D2(1+5) + D3(1+10)
    expect(await ctx.db.profile.count()).toBe(1 + 2 + 4 + 6 + 11);
    // ventas por vendedor = (mensual + anual) + 2 meses × (ceil(m/2) + ceil(a/2))
    const perSeller = (m: number, a: number) =>
      m + a + 2 * (Math.ceil(m / 2) + Math.ceil(a / 2));
    const expectedSales =
      perSeller(6, 8) +
      perSeller(40, 13) +
      3 * perSeller(25, 9) +
      5 * perSeller(31, 11) +
      10 * perSeller(21, 10);
    expect(await ctx.db.sale.count()).toBe(expectedSales);

    const v2 = await ctx.db.profile.findUniqueOrThrow({
      where: { email: 'vendedor2.ultra@connexo.ec' },
    });
    expect(v2.tier).toBe('ULTRA');
    const v1Sales = await ctx.db.sale.findMany({
      where: { seller_id: res.body.vendedor1.id },
    });
    const v1Wallet = v1Sales.reduce(
      (acc, s) => acc + Number(s.commission_earned),
      0,
    );
    const v1 = await ctx.db.profile.findUniqueOrThrow({
      where: { id: res.body.vendedor1.id },
    });
    expect(Number(v1.wallet_balance)).toBeCloseTo(v1Wallet);

    expect(await ctx.db.notification.count()).toBe(0);
    await loginToken(ctx, 'distribuidor3@connexo.ec');
  });

  it('purgeAllData conserva solo al master, el inventario y las sedes', async () => {
    await ctx
      .http()
      .post('/sellers/admin/seed-scenario')
      .set(auth())
      .send({ adminId })
      .expect(201);
    await ctx.db.inventory.create({ data: { name: 'X' } });
    await ctx.db.sede.create({ data: { nombre_sede: 'S' } });

    await ctx.http().post('/sellers/admin/purge').set(auth()).expect(200);

    expect(await ctx.db.profile.findMany({ select: { email: true } })).toEqual([
      { email: 'master@connexo.ec' },
    ]);
    expect(await ctx.db.sale.count()).toBe(0);
    expect(await ctx.db.inventory.count()).toBe(1);
    expect(await ctx.db.sede.count()).toBe(1);
  });
});
