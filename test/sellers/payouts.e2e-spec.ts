import {
  createSellersApp,
  insertProfile,
  loginToken,
  masterToken,
  resetSellersDb,
  type SellersTestContext,
} from '../support/sellers.js';

describe('Sellers · pagos, cumplimiento y modo prueba (e2e)', () => {
  let ctx: SellersTestContext;
  let admin: string;
  let sellerId: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createSellersApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetSellersDb(ctx.db);
    admin = await masterToken(ctx);
    sellerId = await insertProfile(ctx.db, { email: 'v1@connexo.ec' });
  });

  it('pagos: alta, orden, factura, pago y borrado', async () => {
    const http = ctx.http();
    const nuevo = (period: string) =>
      http
        .post('/sellers/payouts')
        .set(auth(admin))
        .send({
          seller_id: sellerId,
          period,
          concept: 'COMISIONES',
          amount: 12.5,
          notes: null,
        })
        .expect(201);
    const enero = await nuevo('2026-01');
    await nuevo('2026-03');
    expect(enero.body).toMatchObject({ amount: 12.5, status: 'PENDIENTE' });

    const list = await http
      .get('/sellers/payouts')
      .query({ seller_id: sellerId })
      .set(auth(admin))
      .expect(200);
    expect(list.body.map((p: { period: string }) => p.period)).toEqual([
      '2026-03',
      '2026-01',
    ]);

    const facturada = await http
      .patch(`/sellers/payouts/${enero.body.id}`)
      .set(auth(admin))
      .send({ invoice_number: '001-001-1', status: 'FACTURADA' })
      .expect(200);
    expect(facturada.body.status).toBe('FACTURADA');

    await http
      .patch(`/sellers/payouts/${enero.body.id}`)
      .set(auth(admin))
      .send({ status: 'OTRO' })
      .expect(400);

    await http
      .delete(`/sellers/payouts/${enero.body.id}`)
      .set(auth(admin))
      .expect(200);
    const after = await http
      .get('/sellers/payouts')
      .query({ seller_id: sellerId })
      .set(auth(admin));
    expect(after.body).toHaveLength(1);
  });

  it('cumplimiento: aceptar términos y RUC por PATCH y listarlos', async () => {
    await ctx
      .http()
      .patch(`/sellers/profiles/${sellerId}`)
      .set(auth(admin))
      .send({
        ruc: '1790012345001',
        terms_accepted_at: '2026-12-01T00:00:00.000Z',
        terms_version: 'v1',
      })
      .expect(200);
    const res = await ctx
      .http()
      .get('/sellers/profiles/compliance')
      .set(auth(admin))
      .expect(200);
    expect(res.body).toContainEqual({
      id: sellerId,
      ruc: '1790012345001',
      terms_accepted_at: '2026-12-01T00:00:00.000Z',
      terms_version: 'v1',
    });
  });

  it('modo prueba: solo el Super Admin entra como otra cuenta', async () => {
    const res = await ctx
      .http()
      .post('/sellers/auth/impersonate')
      .set(auth(admin))
      .send({ email: 'V1@connexo.ec' })
      .expect(200);
    expect(res.body.user.id).toBe(sellerId);
    const me = await ctx
      .http()
      .get(`/sellers/profiles/${sellerId}`)
      .set(auth(res.body.token));
    expect(me.status).toBe(200);

    const seller = await loginToken(ctx, 'v1@connexo.ec');
    await ctx
      .http()
      .post('/sellers/auth/impersonate')
      .set(auth(seller))
      .send({ email: 'v1@connexo.ec' })
      .expect(403);
    await ctx
      .http()
      .post('/sellers/auth/impersonate')
      .send({ email: 'v1@connexo.ec' })
      .expect(401);
    await ctx
      .http()
      .post('/sellers/auth/impersonate')
      .set(auth(admin))
      .send({ email: 'nadie@connexo.ec' })
      .expect(404);
  });
});
