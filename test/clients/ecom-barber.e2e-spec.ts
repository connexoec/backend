import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

const nextDow = (dow: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((dow - d.getUTCDay() + 7) % 7 || 7));
  return d.toISOString().slice(0, 10);
};

/** Paridad con las RPC de ecom y barbería y sus tablas del dueño. */
describe('Clients · ecom y barbería (e2e)', () => {
  let ctx: ClientsTestContext;
  let sid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    sid = await insertAuthUser(ctx.db, { email: 'tienda@x.ec' });
    owner = await accessToken(ctx, 'tienda@x.ec');
  });

  it('place_ecom_order: cliente nuevo E-XXXX, visita al repetir, código por id y aviso', async () => {
    const res = await ctx
      .http()
      .post(`/clients/ecom/${sid}/orders`)
      .send({
        customerName: 'Ana',
        customerEmail: 'ana@x.ec',
        totalPrice: 20,
        items: [{ id: 1 }],
      })
      .expect(201);
    await ctx
      .http()
      .post(`/clients/ecom/${sid}/orders`)
      .send({ customerEmail: 'ana@x.ec', customerName: 'Ana M' })
      .expect(201);

    const client = await ctx.db.ecomClient.findFirstOrThrow({
      where: { seller_id: sid },
    });
    expect(client).toMatchObject({
      name: 'Ana M',
      source: 'pedido',
      visits: 2,
    });
    expect(client.member_code).toMatch(/^E-[0-9A-F]{4}$/);

    const order = await ctx.db.ecomOrder.findUniqueOrThrow({
      where: { id: res.body.id },
    });
    expect(order).toMatchObject({
      status: 'pendiente',
      channel: 'manual',
      order_type: 'domicilio',
    });
    const code = res.body.id.slice(-6);
    const status = await ctx
      .http()
      .get(`/clients/ecom/${sid}/orders/status`)
      .query({ code })
      .expect(200);
    expect(status.body).toMatchObject({
      found: true,
      code: code.toUpperCase(),
      total_price: 20,
    });

    await ctx
      .http()
      .post(`/clients/ecom/${sid}/orders/payment-notice`)
      .send({ code })
      .expect(204);
    expect(
      (await ctx.db.ecomOrder.findUniqueOrThrow({ where: { id: res.body.id } }))
        .payment_status,
    ).toBe('comprobante');

    expect(
      await ctx.db.notification.count({
        where: { user_id: sid, type: 'order', title: 'Nuevo pedido 🛍️' },
      }),
    ).toBe(2);
    // El dueño no crea pedidos a mano (no había política INSERT).
    await ctx
      .http()
      .post('/clients/ecom/orders')
      .set(as(owner))
      .send({})
      .expect(405);
  });

  it('club ecom: exige contacto, reutiliza socio y get_ecom_member devuelve lista', async () => {
    const none = await ctx
      .http()
      .post(`/clients/ecom/${sid}/club`)
      .send({ name: 'X' });
    expect(none.status).toBe(400);
    expect(none.body.message).toBe('Debes proporcionar email o teléfono');

    const a = await ctx
      .http()
      .post(`/clients/ecom/${sid}/club`)
      .send({ name: 'Beto', phone: '0991' })
      .expect(200);
    const b = await ctx
      .http()
      .post(`/clients/ecom/${sid}/club`)
      .send({ name: 'Beto R', phone: '0991' })
      .expect(200);
    expect(b.body.member_code).toBe(a.body.member_code);

    const found = await ctx
      .http()
      .get(`/clients/ecom/${sid}/members`)
      .query({ query: a.body.member_code })
      .expect(200);
    expect(found.body).toEqual([
      expect.objectContaining({ name: 'Beto R', source: 'club_ecom' }),
    ]);
    expect(
      (
        await ctx
          .http()
          .get(`/clients/ecom/${sid}/members`)
          .query({ query: 'nadie' })
      ).body,
    ).toEqual([]);

    const mine = await ctx
      .http()
      .get('/clients/ecom/clients')
      .query({ source: 'club_ecom,manual', order: 'created_at.desc' })
      .set(as(owner))
      .expect(200);
    expect(mine.body).toHaveLength(1);
  });

  it('place_ecom_appointment: horario del profesional, cupo, código y aviso con fecha', async () => {
    const monday = nextDow(1);
    const staff = await ctx
      .http()
      .post('/clients/ecom/staff')
      .set(as(owner))
      .send({
        name: 'Carla',
        is_active: true,
        working_hours: [
          { day: 1, isOpen: true, openTime: '09:00', closeTime: '18:00' },
        ],
      })
      .expect(201);
    const book = (body: object) =>
      ctx
        .http()
        .post(`/clients/ecom/${sid}/appointments`)
        .send({
          staffId: staff.body.id,
          name: 'Ana',
          date: monday,
          time: '10:00',
          ...body,
        })
        .expect(200);

    expect((await book({ date: '2020-01-06' })).body).toEqual({
      ok: false,
      error: 'past_date',
    });
    expect((await book({ date: nextDow(2) })).body).toEqual({
      ok: false,
      error: 'staff_closed',
    });
    expect((await book({ time: '18:00' })).body).toEqual({
      ok: false,
      error: 'outside_hours',
    });

    const ok = await book({});
    expect(ok.body).toMatchObject({
      ok: true,
      staff_name: 'Carla',
      appointment_date: monday,
      appointment_time: '10:00',
    });
    expect(ok.body.confirmation_code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect((await book({})).body).toEqual({ ok: false, error: 'slot_taken' });

    const [, m, d] = monday.split('-');
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: sid } }),
    ).toMatchObject({
      title: 'Nueva cita 📅',
      body: `Ana · ${d}/${m} 10:00 · Carla`,
    });

    const avail = await ctx
      .http()
      .get(`/clients/ecom/${sid}/appointments/availability`)
      .query({ staffId: staff.body.id, date: monday });
    expect(avail.body).toEqual({ taken: ['10:00'] });
    const st = await ctx
      .http()
      .get(`/clients/ecom/${sid}/appointments/status`)
      .query({ code: ok.body.confirmation_code.toLowerCase() });
    expect(st.body).toMatchObject({
      found: true,
      appointment_date: monday,
      staff_name: 'Carla',
    });
    expect(
      (await ctx.http().get(`/clients/ecom/${sid}/staff`)).body,
    ).toHaveLength(1);
  });

  it('barbería: club B-XXXX, reserva con barbero ocupado, socio con sellos y estado', async () => {
    const staff = await ctx
      .http()
      .post('/clients/barber/staff')
      .set(as(owner))
      .send({ name: 'Leo', is_active: true })
      .expect(201);

    const joined = await ctx
      .http()
      .post(`/clients/barber/${sid}/club`)
      .send({ name: 'Dani', email: 'DANI@x.ec' })
      .expect(200);
    expect(joined.body).toMatchObject({
      visits: 1,
      already_member: false,
      name: 'Dani',
    });
    expect(joined.body.member_code).toMatch(/^B-[A-HJ-NP-Z2-9]{4}$/);
    const again = await ctx
      .http()
      .post(`/clients/barber/${sid}/club`)
      .send({ name: ' ', email: 'dani@x.ec' })
      .expect(200);
    expect(again.body).toMatchObject({
      visits: 2,
      already_member: true,
      name: 'Dani',
    });

    const member = await ctx
      .http()
      .get(`/clients/barber/${sid}/members`)
      .query({ identifier: joined.body.member_code.toLowerCase() });
    expect(member.body).toMatchObject({ found: true, visits: 2, stamps: 0 });

    const reserve = (body: object) =>
      ctx
        .http()
        .post(`/clients/barber/${sid}/reservations`)
        .send({
          staffId: staff.body.id,
          name: 'Dani',
          date: '2027-01-10',
          time: '11:00',
          ...body,
        })
        .expect(200);
    const r = await reserve({ service: 'Corte' });
    expect(r.body).toMatchObject({
      ok: true,
      staff_name: 'Leo',
      reservation_date: '2027-01-10',
    });
    expect((await reserve({})).body).toEqual({
      ok: false,
      error: 'slot_taken',
    });
    expect((await reserve({ name: '' })).body).toEqual({
      ok: false,
      error: 'name_required',
    });

    const st = await ctx
      .http()
      .get(`/clients/barber/${sid}/reservations/status`)
      .query({ code: r.body.confirmation_code });
    expect(st.body).toMatchObject({
      found: true,
      service_name: 'Corte',
      reservation_date: '2027-01-10',
    });
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: sid } }),
    ).toMatchObject({ title: 'Nueva reserva ✂️' });

    const list = await ctx
      .http()
      .get('/clients/barber/reservations')
      .set(as(owner))
      .expect(200);
    expect(list.body[0].reservation_date).toBe('2027-01-10');
  });

  it('secretos PayPhone: solo el dueño, upsert y lectura', async () => {
    expect(
      (await ctx.http().get('/clients/payment-secrets/barber').set(as(owner)))
        .body,
    ).toEqual({ secrets: null });
    await ctx
      .http()
      .put('/clients/payment-secrets/barber')
      .set(as(owner))
      .send({ payphone_token: 'tok', payphone_client_id: 'cid' })
      .expect(204);
    expect(
      (await ctx.http().get('/clients/payment-secrets/barber').set(as(owner)))
        .body,
    ).toEqual({
      secrets: { payphone_token: 'tok', payphone_client_id: 'cid' },
    });
    await ctx.http().get('/clients/payment-secrets').expect(401);
  });
});
