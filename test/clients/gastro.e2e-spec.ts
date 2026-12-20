import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

/** Paridad con las RPC place_gastro_* / get_gastro_* y las tablas del restaurante. */
describe('Clients · gastro (e2e)', () => {
  let ctx: ClientsTestContext;
  let rid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const pub = (path: string) => `/clients/gastro/${rid}${path}`;

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    rid = await insertAuthUser(ctx.db, { email: 'resto@x.ec' });
    owner = await accessToken(ctx, 'resto@x.ec');
  });

  it('place_gastro_order: código de 5, cliente nuevo con visita, aviso y estado', async () => {
    const res = await ctx
      .http()
      .post(pub('/orders'))
      .send({
        items: [{ id: 'p1', qty: 2 }],
        totalPrice: 12.5,
        orderType: ' ',
        customerName: ' Ana ',
        customerPhone: '0991',
      })
      .expect(201);
    expect(res.body.verification_code).toMatch(/^[0-9A-Z]{5}$/);

    const order = await ctx.db.order.findUniqueOrThrow({
      where: { id: res.body.id },
    });
    expect(order).toMatchObject({
      order_type: 'mesa',
      status: 'pendiente',
      payment_status: 'pendiente',
      customer_name: 'Ana',
      visitor_email: '0991',
    });

    const client = await ctx.db.gastroClient.findFirstOrThrow({
      where: { restaurant_id: rid },
    });
    expect(client).toMatchObject({
      name: 'Ana',
      phone: '0991',
      source: 'pedido',
      visits: 1,
    });
    expect(client.member_code).toMatch(/^[0-9A-F]{6}$/);

    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: rid } }),
    ).toMatchObject({
      type: 'order',
      title: 'Nuevo pedido 🧾',
      url: '?tab=orders',
    });

    const status = await ctx
      .http()
      .get(pub('/orders/status'))
      .query({ code: res.body.verification_code.toLowerCase() })
      .expect(200);
    expect(status.body).toMatchObject({
      found: true,
      status: 'pendiente',
      total_price: 12.5,
      code: res.body.verification_code,
    });
    expect(
      (await ctx.http().get(pub('/orders/status')).query({ code: 'ZZZZZ' }))
        .body,
    ).toEqual({ found: false });

    const fake = await ctx
      .http()
      .post('/clients/gastro/00000000-0000-4000-8000-000000000000/orders')
      .send({});
    expect(fake.status).toBe(400);
    expect(fake.body.message).toBe('Restaurante no encontrado');
  });

  it('socio: pedido con código suma visita, get_gastro_member por teléfono y movimientos', async () => {
    const club = await ctx
      .http()
      .post(pub('/club'))
      .send({ name: 'Beto', email: 'BETO@x.ec', phone: '099-111' })
      .expect(200);
    expect(club.body).toMatchObject({
      name: 'Beto',
      is_vip: false,
      discount_percent: 0,
    });
    const code = club.body.member_code as string;

    await ctx
      .http()
      .post(pub('/orders'))
      .send({ memberCode: code.toLowerCase(), totalPrice: 5 })
      .expect(201);
    expect(
      (
        await ctx.db.gastroClient.findFirstOrThrow({
          where: { member_code: code },
        })
      ).visits,
    ).toBe(1);

    const byPhone = await ctx
      .http()
      .get(pub('/members'))
      .query({ identifier: '(099) 111' })
      .expect(200);
    expect(byPhone.body).toMatchObject({
      found: true,
      member_code: code,
      name: 'Beto',
      visits: 1,
    });
    expect(byPhone.body.movements).toHaveLength(1);
    expect(byPhone.body.movements[0]).toMatchObject({
      total: 5,
      status: 'pendiente',
    });
    expect(
      (await ctx.http().get(pub('/members')).query({ identifier: ' ' })).body,
    ).toEqual({ found: false });
  });

  it('notify_gastro_payment y submit_gastro_invoice (copia la factura al socio)', async () => {
    const club = await ctx
      .http()
      .post(pub('/club'))
      .send({ name: 'Cata', email: 'c@x.ec' })
      .expect(200);
    const order = await ctx
      .http()
      .post(pub('/orders'))
      .send({ memberCode: club.body.member_code })
      .expect(201);
    const code = order.body.verification_code;

    expect(
      (
        await ctx
          .http()
          .post(pub('/orders/payment-notice'))
          .send({ code: ` ${code.toLowerCase()} ` })
      ).body,
    ).toEqual({ ok: true });
    expect(
      (await ctx.db.order.findUniqueOrThrow({ where: { id: order.body.id } }))
        .payment_status,
    ).toBe('comprobante');
    await ctx.db.order.update({
      where: { id: order.body.id },
      data: { payment_status: 'pagado' },
    });
    expect(
      (await ctx.http().post(pub('/orders/payment-notice')).send({ code }))
        .body,
    ).toEqual({ ok: false });

    const inv = await ctx
      .http()
      .post(pub('/orders/invoice'))
      .send({ code, name: 'Cata SA', taxId: '0999', email: ' ' })
      .expect(200);
    expect(inv.body).toEqual({ ok: true });
    expect(
      await ctx.db.order.findUniqueOrThrow({ where: { id: order.body.id } }),
    ).toMatchObject({
      needs_invoice: true,
      billing_name: 'Cata SA',
      billing_tax_id: '0999',
      billing_email: null,
    });
    expect(
      await ctx.db.gastroClient.findFirstOrThrow({
        where: { member_code: club.body.member_code },
      }),
    ).toMatchObject({
      billing_name: 'Cata SA',
      billing_tax_id: '0999',
    });
    expect(
      (await ctx.http().post(pub('/orders/invoice')).send({ code: 'NOPE1' }))
        .body,
    ).toEqual({ ok: false });
  });

  it('place_gastro_reservation: autoConfirm, fecha como YYYY-MM-DD y estado por código', async () => {
    await ctx.db.profile.update({
      where: { id: rid },
      data: { reservationSettings: { autoConfirm: true } },
    });
    const missing = await ctx
      .http()
      .post(pub('/reservations'))
      .send({ name: ' ', date: '2026-12-24', time: '20:00' });
    expect(missing.body.message).toBe('Nombre requerido');

    const res = await ctx
      .http()
      .post(pub('/reservations'))
      .send({
        name: 'Dani',
        email: 'DANI@x.ec',
        partySize: 0,
        date: '2026-12-24',
        time: ' 20:00 ',
      })
      .expect(201);
    expect(res.body).toMatchObject({ ok: true, status: 'confirmada' });

    const list = await ctx
      .http()
      .get('/clients/gastro/reservations')
      .set(as(owner))
      .expect(200);
    expect(list.body[0]).toMatchObject({
      reservation_date: '2026-12-24',
      reservation_time: '20:00',
      party_size: 1,
      customer_email: 'dani@x.ec',
    });

    const status = await ctx
      .http()
      .get(pub('/reservations/status'))
      .query({ code: res.body.confirmation_code })
      .expect(200);
    expect(status.body).toMatchObject({
      found: true,
      reservation_date: '2026-12-24',
      status: 'confirmada',
    });

    const upd = await ctx
      .http()
      .patch(`/clients/gastro/reservations/${res.body.id}`)
      .set(as(owner))
      .send({ table_number: '7', reservation_date: '2026-12-25' })
      .expect(200);
    expect(upd.body).toMatchObject({
      table_number: '7',
      reservation_date: '2026-12-25',
    });
    expect(
      await ctx.db.gastroClient.count({ where: { source: 'reserva' } }),
    ).toBe(1);
  });

  it('disponibilidad del menú por receta y recepción de compras', async () => {
    const item = await ctx
      .http()
      .post('/clients/gastro/inventory')
      .set(as(owner))
      .send({ name: 'Queso', unit: 'kg', stock_qty: 1 })
      .expect(201);
    await ctx.db.profile.update({
      where: { id: rid },
      data: {
        products: [
          { id: 'pizza', recipe: [{ itemId: item.body.id, qty: 2 }] },
          { id: 'agua', recipe: [] },
        ],
      },
    });
    expect(
      (await ctx.http().get(pub('/menu/availability')).expect(200)).body,
    ).toEqual({ unavailable: ['pizza'] });

    const purchase = await ctx
      .http()
      .post('/clients/gastro/purchases')
      .set(as(owner))
      .send({
        item_id: item.body.id,
        item_name: 'Queso',
        qty: 3,
        unit_cost: 4,
        total_cost: 12,
        status: 'pedido',
      })
      .expect(201);
    expect(
      (
        await ctx
          .http()
          .post(`/clients/gastro/purchases/${purchase.body.id}/receive`)
          .set(as(owner))
          .expect(200)
      ).body,
    ).toEqual({ ok: true });
    expect(
      (
        await ctx
          .http()
          .post(`/clients/gastro/purchases/${purchase.body.id}/receive`)
          .set(as(owner))
      ).body,
    ).toEqual({ ok: true, already: true });

    const inv = await ctx
      .http()
      .get('/clients/gastro/inventory')
      .set(as(owner))
      .expect(200);
    expect(inv.body[0]).toMatchObject({
      stock_qty: 4,
      supplier_status: 'recibido',
    });
    expect((await ctx.http().get(pub('/menu/availability'))).body).toEqual({
      unavailable: [],
    });
  });
});
