import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

const localDate = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(
    new Date(Date.now() + days * 86_400_000),
  );

/** Paridad con las RPC y triggers de la librería. */
describe('Clients · librería (e2e)', () => {
  let ctx: ClientsTestContext;
  let sid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  const setShop = (plan: string, books_settings: object = {}) =>
    ctx.db.profile.upsert({
      where: { id: sid },
      create: { id: sid, plan, books_settings },
      update: { plan, books_settings },
    });

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    sid = await insertAuthUser(ctx.db, { email: 'libros@x.ec' });
    owner = await accessToken(ctx, 'libros@x.ec');
    await setShop('ultra', {
      deliveryEnabled: true,
      deliveryFee: 3,
      freeShippingFrom: 50,
      giftWrapFee: 2,
      holdDays: 3,
    });
  });

  const title = async (body: object) =>
    (
      await ctx
        .http()
        .post('/clients/books/titles')
        .set(as(owner))
        .send({ title: 'X', price: 10, ...body })
        .expect(201)
    ).body;

  it('tg_books_title_guard: límite del plan, título recortado e ISBN normalizado; importación en lote', async () => {
    const t = await title({ title: '  Rayuela  ', isbn: '978-84-376 0494-x' });
    expect(t).toMatchObject({ title: 'Rayuela', isbn: '978843760494X' });
    const batch = await ctx
      .http()
      .post('/clients/books/titles')
      .set(as(owner))
      .send([{ title: 'A' }, { title: 'B' }])
      .expect(201);
    expect(batch.body).toHaveLength(2);

    await setShop('free');
    await ctx.db.booksTitle.createMany({
      data: Array.from({ length: 47 }, (_, i) => ({
        shop_profile_id: sid,
        title: `T${i}`,
      })),
    });
    const over = await ctx
      .http()
      .post('/clients/books/titles')
      .set(as(owner))
      .send({ title: 'Z' });
    expect(over.body).toMatchObject({
      message: 'catalog_limit',
      details: 'Tu plan permite 50 títulos.',
    });
  });

  it('place_books_order: stock, socio con descuento, envío gratis, empaque, aviso; cancelar devuelve stock', async () => {
    const a = await title({ title: 'Rayuela', price: 20, stock: 2 });
    const b = await title({ title: 'Ficciones', price: 15 });
    await ctx
      .http()
      .post(`/clients/books/${sid}/club`)
      .send({ name: 'Ana', email: 'ana@x.ec' })
      .expect(200);
    const reader = await ctx.db.booksReader.findFirstOrThrow({
      where: { shop_profile_id: sid },
    });
    await ctx.db.booksReader.update({
      where: { id: reader.id },
      data: { discount_percent: 10 },
    });

    const place = (body: object) =>
      ctx
        .http()
        .post(`/clients/books/${sid}/orders`)
        .send({ name: 'Ana', email: 'ana@x.ec', ...body })
        .expect(200);
    expect((await place({ items: [{ id: a.id, qty: 3 }] })).body).toEqual({
      ok: false,
      error: 'out_of_stock',
      title: 'Rayuela',
      available: 2,
    });
    expect(
      (await place({ items: [{ id: a.id }], deliveryType: 'envio' })).body,
    ).toEqual({ ok: false, error: 'address_required' });

    const ok = await place({
      items: [{ id: a.id }, { id: a.id }, { id: b.id }, { id: 'no' }],
      deliveryType: 'envio',
      address: 'Av. 1',
      giftWrap: true,
      memberCode: reader.member_code.toLowerCase(),
    });
    // 2×20 + 15 = 55; −10 % = 5,50 → 49,50 < 50: cobra envío 3; empaque 2 → 54,50
    expect(ok.body).toMatchObject({
      ok: true,
      items_count: 3,
      subtotal: 55,
      discount_amount: 5.5,
      delivery_fee: 3,
      gift_wrap_fee: 2,
      total: 54.5,
      member_code: reader.member_code.toUpperCase(),
      hold_days: 3,
    });
    expect(
      (await ctx.db.booksTitle.findUniqueOrThrow({ where: { id: a.id } }))
        .stock,
    ).toBe(0);
    expect(
      await ctx.db.notification.findFirstOrThrow({
        where: { user_id: sid, type: 'order' },
      }),
    ).toMatchObject({
      title: 'Nuevo pedido de libros 📚',
      body: 'Ana · 3 libros · $54.50 · envío',
    });

    const st = await ctx
      .http()
      .get(`/clients/books/${sid}/orders/status`)
      .query({ code: ok.body.tracking_code.toLowerCase() });
    expect(st.body).toMatchObject({
      found: true,
      kind: 'order',
      total: 54.5,
      items_count: 3,
    });

    expect(
      (
        await ctx
          .http()
          .post(`/clients/books/${sid}/orders/cancel`)
          .send({ code: ok.body.tracking_code })
      ).body,
    ).toEqual({ ok: true });
    expect(
      (await ctx.db.booksTitle.findUniqueOrThrow({ where: { id: a.id } }))
        .stock,
    ).toBe(2);
    const reopen = await ctx
      .http()
      .patch(`/clients/books/orders/${ok.body.id}`)
      .set(as(owner))
      .send({ status: 'recibido' });
    expect(reopen.body.message).toBe('order_cancelled_final');
  });

  it('entregar suma ventas y gasto del socio; borrar un pedido abierto devuelve stock', async () => {
    const a = await title({ title: 'Rayuela', price: 20, stock: 5 });
    const joined = await ctx
      .http()
      .post(`/clients/books/${sid}/club`)
      .send({ name: 'Leo', phone: '099' })
      .expect(200);
    const order = await ctx
      .http()
      .post(`/clients/books/${sid}/orders`)
      .send({
        name: 'Leo',
        phone: '099',
        items: [{ id: a.id, qty: 2 }],
        memberCode: joined.body.member_code,
      })
      .expect(200);

    await ctx
      .http()
      .patch(`/clients/books/orders/${order.body.id}`)
      .set(as(owner))
      .send({ status: 'entregado' })
      .expect(200);
    await ctx
      .http()
      .patch(`/clients/books/orders/${order.body.id}`)
      .set(as(owner))
      .send({ payment_status: 'pagado' })
      .expect(200);
    expect(
      await ctx.db.booksTitle.findUniqueOrThrow({ where: { id: a.id } }),
    ).toMatchObject({ sold_count: 2, stock: 3 });
    const reader = await ctx.db.booksReader.findFirstOrThrow({
      where: { member_code: joined.body.member_code },
    });
    expect(reader.orders_count).toBe(1);
    expect(reader.total_spent.toNumber()).toBe(40);

    const open = await ctx
      .http()
      .post(`/clients/books/${sid}/orders`)
      .send({ name: 'Leo', phone: '099', items: [{ id: a.id }] })
      .expect(200);
    expect(
      (await ctx.db.booksTitle.findUniqueOrThrow({ where: { id: a.id } }))
        .stock,
    ).toBe(2);
    await ctx
      .http()
      .delete(`/clients/books/orders/${open.body.id}`)
      .set(as(owner))
      .expect(204);
    expect(
      (await ctx.db.booksTitle.findUniqueOrThrow({ where: { id: a.id } }))
        .stock,
    ).toBe(3);
  });

  it('tarjetas de regalo: solicitar, activar y canjear hasta agotar', async () => {
    const req = await ctx
      .http()
      .post(`/clients/books/${sid}/giftcards`)
      .send({ amount: 25, buyerName: 'Eva', buyerPhone: '1' })
      .expect(200);
    expect(req.body).toMatchObject({ ok: true, amount: 25 });
    expect(req.body.code).toMatch(/^G-[A-HJ-NP-Z2-9]{6}$/);
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: sid } }),
    ).toMatchObject({
      body: 'Eva pidió una tarjeta de $25.00',
    });
    const card = await ctx.db.booksGiftcard.findFirstOrThrow({
      where: { code: req.body.code },
    });
    const redeem = (amount: number) =>
      ctx
        .http()
        .post('/clients/books/giftcards/redeem')
        .set(as(owner))
        .send({ code: req.body.code, amount })
        .expect(200);

    expect((await redeem(5)).body).toEqual({
      ok: false,
      error: 'not_active',
      status: 'pendiente',
    });
    expect(
      (
        await ctx
          .http()
          .post(`/clients/books/giftcards/${card.id}/activate`)
          .set(as(owner))
          .expect(200)
      ).body,
    ).toEqual({ ok: true });
    expect((await redeem(30)).body).toEqual({
      ok: false,
      error: 'insufficient',
      balance: 25,
    });
    expect((await redeem(10)).body).toEqual({
      ok: true,
      balance: 15,
      status: 'activa',
      code: req.body.code,
    });
    expect((await redeem(15)).body).toMatchObject({
      ok: true,
      balance: 0,
      status: 'agotada',
    });
    const pub = await ctx
      .http()
      .get(`/clients/books/${sid}/giftcards/status`)
      .query({ code: req.body.code });
    expect(pub.body).toMatchObject({
      found: true,
      status: 'agotada',
      balance: 0,
      amount: 25,
    });
  });

  it('eventos con cupo, encargos, lista de espera, listas escolares e insights', async () => {
    const ev = await ctx
      .http()
      .post('/clients/books/events')
      .set(as(owner))
      .send({
        title: 'Club de lectura',
        event_date: localDate(5),
        capacity: 3,
        price: 5,
        is_published: true,
      })
      .expect(201);
    const rsvp = (body: object) =>
      ctx
        .http()
        .post(`/clients/books/${sid}/rsvps`)
        .send({ eventId: ev.body.id, name: 'Ana', phone: '1', ...body })
        .expect(200);
    const r1 = await rsvp({ seats: 2 });
    expect(r1.body).toMatchObject({
      ok: true,
      seats: 2,
      total: 10,
      event_date: localDate(5),
    });
    expect((await rsvp({})).body).toEqual({
      ok: false,
      error: 'already_booked',
    });
    expect((await rsvp({ phone: '2', seats: 2 })).body).toEqual({
      ok: false,
      error: 'event_full',
      seats_left: 1,
    });
    const events = await ctx
      .http()
      .get(`/clients/books/${sid}/events`)
      .expect(200);
    expect(events.body).toEqual([
      expect.objectContaining({
        title: 'Club de lectura',
        seats_taken: 2,
        seats_left: 1,
        price: 5,
      }),
    ]);
    expect(
      (
        await ctx
          .http()
          .post(`/clients/books/${sid}/rsvps/cancel`)
          .send({ code: r1.body.code })
      ).body,
    ).toEqual({ ok: true });

    const enc = await ctx
      .http()
      .post(`/clients/books/${sid}/requests`)
      .send({ name: 'Lu', email: 'lu@x.ec', title: 'Pedro Páramo' })
      .expect(200);
    expect(enc.body.tracking_code).toMatch(/^E-[A-HJ-NP-Z2-9]{5}$/);
    expect(
      await ctx.db.notification.findFirstOrThrow({
        where: { user_id: sid, type: 'lead' },
      }),
    ).toMatchObject({
      body: 'Lu busca «Pedro Páramo»',
    });

    const t = await title({ title: 'Agotado', stock: 0 });
    for (let i = 0; i < 2; i++) {
      expect(
        (
          await ctx
            .http()
            .post(`/clients/books/${sid}/waitlist`)
            .send({ titleId: t.id, email: 'lu@x.ec' })
            .expect(200)
        ).body,
      ).toEqual({ ok: true });
    }
    await ctx
      .http()
      .post('/clients/books/lists')
      .set(as(owner))
      .send({
        name: '3ro A',
        items: [{ title_id: t.id, qty: 2 }, { title_id: 'x' }],
      })
      .expect(201);
    const lists = await ctx
      .http()
      .get(`/clients/books/${sid}/lists`)
      .expect(200);
    expect(lists.body).toEqual([
      expect.objectContaining({
        name: '3ro A',
        items: [expect.objectContaining({ qty: 2, available: false })],
      }),
    ]);

    const insights = await ctx
      .http()
      .get('/clients/books/insights')
      .query({ days: 30 })
      .set(as(owner))
      .expect(200);
    expect(insights.body).toMatchObject({
      ok: true,
      days: 30,
      open_requests: 1,
      events: { upcoming: 1, seats: 0 },
    });
    expect(insights.body.monthly).toHaveLength(6);
    expect(insights.body.daily).toHaveLength(14);
    expect(
      (await ctx.http().get(`/clients/books/${sid}/titles`).query({ limit: 1 }))
        .body,
    ).toHaveLength(1);
  });
});
