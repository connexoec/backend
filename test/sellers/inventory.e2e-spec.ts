import {
  createSellersApp,
  insertProfile,
  masterToken,
  resetSellersDb,
  type SellersTestContext,
} from '../support/sellers.js';

describe('Sellers · inventario y pedidos (e2e)', () => {
  let ctx: SellersTestContext;
  let token: string;
  let adminId: string;
  let distId: string;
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
      email: 'd@connexo.ec',
      role: 'DISTRIBUTOR',
      full_name: 'Dist',
    });
  });

  const addItem = (body: object) =>
    ctx.http().post('/sellers/inventory').set(auth()).send(body).expect(201);

  it('CRUD, filtro por sede y orden por nombre', async () => {
    await addItem({
      name: 'Pulsera',
      sede_id: 'sede-ve-1',
      stock_quantity: 3,
      price: 5.5,
    });
    const card = await addItem({
      name: 'Tarjeta',
      stock_quantity: '10',
      price: '0.45',
    });
    expect(card.body).toMatchObject({
      category: 'NFC',
      unit_type: 'UNIDAD',
      price: 0.45,
      sede_id: 'sede-ec-1',
    });

    const all = await ctx.http().get('/sellers/inventory').set(auth());
    expect(all.body.map((i: { name: string }) => i.name)).toEqual([
      'Pulsera',
      'Tarjeta',
    ]);
    const ve = await ctx
      .http()
      .get('/sellers/inventory')
      .query({ sede: 'Venezuela' })
      .set(auth());
    expect(ve.body.map((i: { name: string }) => i.name)).toEqual(['Pulsera']);
    const ec = await ctx
      .http()
      .get('/sellers/inventory')
      .query({ sede: 'Ecuador' })
      .set(auth());
    expect(ec.body.map((i: { name: string }) => i.name)).toEqual(['Tarjeta']);

    await ctx
      .http()
      .patch(`/sellers/inventory/${card.body.id}`)
      .set(auth())
      .send({ price: 1 })
      .expect(200);
    const stock = await ctx
      .http()
      .post(`/sellers/inventory/${card.body.id}/stock`)
      .set(auth())
      .send({ quantity: 20, type: 'sub' });
    expect(stock.status).toBe(422);
    expect(stock.body.message).toBe('Stock insuficiente');

    await ctx
      .http()
      .delete(`/sellers/inventory/${card.body.id}`)
      .set(auth())
      .expect(200);
    expect(await ctx.db.inventory.count()).toBe(1);
  });

  it('pedido de stock: aviso a super admins, aprobación descuenta una vez y avisa al distribuidor', async () => {
    const item = await addItem({ name: 'Tarjeta', stock_quantity: 10 });
    const req = await ctx
      .http()
      .post('/sellers/inventory-requests')
      .set(auth())
      .send({
        distributorId: distId,
        items: [
          { product_id: item.body.id, quantity: 4, product_name: 'Tarjeta' },
        ],
      })
      .expect(201);
    expect(req.body).toMatchObject({ status: 'PENDING', notes: '' });

    const adminNotice = await ctx.db.notification.findFirstOrThrow({
      where: { user_id: adminId },
    });
    expect(adminNotice).toMatchObject({
      type: 'stock',
      title: '📦 Pedido de stock',
      body: 'Dist solicitó inventario (1 productos)',
      url: '?tab=inventory',
    });

    const approve = () =>
      ctx
        .http()
        .patch(`/sellers/inventory-requests/${req.body.id}/status`)
        .set(auth())
        .send({ status: 'APPROVED' })
        .expect(200);
    await approve();
    await approve();

    expect(
      (
        await ctx.db.inventory.findUniqueOrThrow({
          where: { id: item.body.id },
        })
      ).stock_quantity,
    ).toBe(6);
    const distNotices = await ctx.db.notification.findMany({
      where: { user_id: distId },
    });
    expect(distNotices).toHaveLength(1);
    expect(distNotices[0]).toMatchObject({
      type: 'stock_status',
      title: '✅ Pedido aprobado',
    });

    const mine = await ctx
      .http()
      .get('/sellers/inventory-requests')
      .query({ distributorId: distId })
      .set(auth());
    expect(mine.body).toHaveLength(1);
  });
});
