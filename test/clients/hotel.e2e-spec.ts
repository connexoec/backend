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

/** Paridad con las RPC del hotel (tarifas, bloqueos, servicios, impuestos y club). */
describe('Clients · hotel (e2e)', () => {
  let ctx: ClientsTestContext;
  let hid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    hid = await insertAuthUser(ctx.db, { email: 'hotel@x.ec' });
    owner = await accessToken(ctx, 'hotel@x.ec');
    const data = {
      plan: 'ultra',
      hotel_settings: { taxPercent: 10, depositPercent: 50 },
    };
    await ctx.db.profile.upsert({
      where: { id: hid },
      create: { id: hid, ...data },
      update: data,
    });
  });

  const post = async (path: string, body: object) =>
    (await ctx.http().post(path).set(as(owner)).send(body).expect(201)).body;

  it('disponibilidad y reserva: tarifa de temporada, bloqueo, servicios, IVA, depósito y aviso', async () => {
    const [d1, d2, d3] = [localDate(5), localDate(6), localDate(7)];
    const room = await post('/clients/hotel/rooms', {
      name: 'Suite',
      base_price: 100,
      units: 2,
      max_adults: 2,
    });
    // Noche d1 con +50 % (general) y la tarifa fija de la habitación gana: 80.
    await post('/clients/hotel/rates', {
      name: 'Alta',
      date_from: d1,
      date_to: d1,
      price_mode: 'porcentaje',
      value: 50,
    });
    await post('/clients/hotel/rates', {
      name: 'Promo',
      room_id: room.id,
      date_from: d1,
      date_to: d1,
      price_mode: 'fijo',
      value: 80,
    });
    await post('/clients/hotel/blocks', {
      room_id: room.id,
      date_from: d2,
      date_to: d2,
      units_blocked: 1,
    });
    const breakfast = await post('/clients/hotel/services', {
      name: 'Desayuno',
      price: 5,
      price_mode: 'por_persona_noche',
    });

    const avail = await ctx
      .http()
      .get(`/clients/hotel/${hid}/availability`)
      .query({ checkIn: d1, checkOut: d3 })
      .expect(200);
    expect(avail.body).toEqual({
      ok: true,
      nights: 2,
      rooms: [
        expect.objectContaining({
          room_id: room.id,
          units_free: 1,
          subtotal: 180,
          nightly_avg: 90,
        }),
      ],
    });

    const place = (body: object = {}) =>
      ctx
        .http()
        .post(`/clients/hotel/${hid}/bookings`)
        .send({
          roomId: room.id,
          checkIn: d1,
          checkOut: d3,
          adults: 2,
          name: 'Ana',
          email: 'ANA@x.ec',
          ...body,
        })
        .expect(200);
    expect((await place({ adults: 3 })).body).toEqual({
      ok: false,
      error: 'capacity_exceeded',
    });
    expect((await place({ roomsCount: 2 })).body).toEqual({
      ok: false,
      error: 'no_availability',
    });

    const ok = await place({
      services: [{ id: breakfast.id }, { id: 'no-uuid' }],
    });
    // 180 habitaciones + 2 personas × 2 noches × 5 = 200; IVA 10 % = 20; total 220; depósito 110.
    expect(ok.body).toMatchObject({
      ok: true,
      nights: 2,
      services_total: 20,
      tax_amount: 20,
      total: 220,
      deposit_required: 110,
    });
    expect(ok.body.member_code).toMatch(/^H-[A-HJ-NP-Z2-9]{4}$/);
    expect((await place()).body).toEqual({
      ok: false,
      error: 'no_availability',
    });

    const [, m1, day1] = d1.split('-');
    const [, m3, day3] = d3.split('-');
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: hid } }),
    ).toMatchObject({
      title: 'Nueva reserva de hotel 🏨',
      body: `Ana · Suite · ${day1}/${m1} → ${day3}/${m3}`,
    });

    const st = await ctx
      .http()
      .get(`/clients/hotel/${hid}/bookings/status`)
      .query({ code: ok.body.confirmation_code });
    expect(st.body).toMatchObject({
      found: true,
      status: 'pendiente',
      total: 220,
      check_in: d1,
      check_in_time: null,
    });

    // tg_hotel_booking_stats: al completar suma la estadía una sola vez.
    for (const status of ['completada', 'en_casa', 'completada']) {
      await ctx
        .http()
        .patch(`/clients/hotel/bookings/${ok.body.id}`)
        .set(as(owner))
        .send({ status })
        .expect(200);
    }
    expect(
      await ctx.db.hotelGuest.findFirstOrThrow({
        where: { hotel_profile_id: hid },
      }),
    ).toMatchObject({
      stays_count: 1,
      nights_total: 2,
    });

    const member = await ctx
      .http()
      .get(`/clients/hotel/${hid}/members`)
      .query({ identifier: 'ana@x.ec' });
    expect(member.body).toMatchObject({
      found: true,
      stays_count: 1,
      member_code: ok.body.member_code,
    });

    const live = await ctx
      .http()
      .get('/clients/hotel/bookings')
      .query({
        status: 'pendiente,confirmada,en_casa,completada',
        'check_in.lte': d3,
        'check_out.gt': d1,
      })
      .set(as(owner))
      .expect(200);
    expect(live.body).toHaveLength(1);
  });

  it('club, descuento de socio y cancelación con días de anticipación', async () => {
    const room = await post('/clients/hotel/rooms', {
      name: 'Doble',
      base_price: 50,
    });
    const joined = await ctx
      .http()
      .post(`/clients/hotel/${hid}/club`)
      .send({ name: 'Leo', phone: '099' })
      .expect(200);
    expect(joined.body).toMatchObject({ ok: true, name: 'Leo', is_vip: false });
    await ctx.db.hotelGuest.updateMany({
      where: { hotel_profile_id: hid },
      data: { discount_percent: 20 },
    });

    const place = (checkIn: string, checkOut: string) =>
      ctx
        .http()
        .post(`/clients/hotel/${hid}/bookings`)
        .send({
          roomId: room.id,
          checkIn,
          checkOut,
          name: 'Leo',
          phone: '099',
          memberCode: joined.body.member_code.toLowerCase(),
        })
        .expect(200);
    const far = await place(localDate(10), localDate(11));
    // 50 − 20 % = 40 + IVA 10 % = 44
    expect(far.body).toMatchObject({
      ok: true,
      discount_amount: 10,
      total: 44,
      member_code: joined.body.member_code,
    });

    const soon = await place(localDate(0), localDate(1));
    const late = await ctx
      .http()
      .post(`/clients/hotel/${hid}/bookings/cancel`)
      .send({ code: soon.body.confirmation_code });
    expect(late.body).toEqual({ ok: false, error: 'too_late', days: 1 });
    const okCancel = await ctx
      .http()
      .post(`/clients/hotel/${hid}/bookings/cancel`)
      .send({ code: far.body.confirmation_code });
    expect(okCancel.body).toEqual({ ok: true });

    expect(
      (await ctx.http().get(`/clients/hotel/${hid}/rooms`)).body,
    ).toHaveLength(1);
    await ctx.db.profile.update({ where: { id: hid }, data: { plan: 'free' } });
    expect(
      (
        await ctx
          .http()
          .post(`/clients/hotel/${hid}/club`)
          .send({ name: 'X', phone: '1' })
      ).body,
    ).toEqual({
      ok: false,
      error: 'club_unavailable',
    });
  });
});
