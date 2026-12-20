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
const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
/** Primer día con 3+ días de anticipación que sea lunes a viernes (horario por defecto 09–18). */
const weekday = () => {
  for (let i = 3; ; i++)
    if (dow(localDate(i)) >= 1 && dow(localDate(i)) <= 5) return localDate(i);
};

/** Paridad con las RPC y triggers de fotografía. */
describe('Clients · fotografía (e2e)', () => {
  let ctx: ClientsTestContext;
  let pid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  const setPlan = (plan: string, photo_settings: object = {}) =>
    ctx.db.profile.upsert({
      where: { id: pid },
      create: { id: pid, plan, theme: 'photo', photo_settings },
      update: { plan, theme: 'photo', photo_settings },
    });

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    pid = await insertAuthUser(ctx.db, { email: 'foto@x.ec' });
    owner = await accessToken(ctx, 'foto@x.ec');
    await setPlan('ultra');
  });

  const newPackage = async (body: object = {}) =>
    (
      await ctx
        .http()
        .post('/clients/photo/packages')
        .set(as(owner))
        .send({
          name: '  Retrato  ',
          kind: 'sesion',
          price: 100,
          duration_min: 60,
          deposit_percent: 30,
          ...body,
        })
        .expect(201)
    ).body;

  it('tg_photo_guard: límites por plan con el código en el mensaje', async () => {
    await setPlan('free');
    for (let i = 0; i < 3; i++) await newPackage();
    const over = await ctx
      .http()
      .post('/clients/photo/packages')
      .set(as(owner))
      .send({ name: 'X', kind: 'sesion' });
    expect(over.status).toBe(400);
    expect(over.body).toMatchObject({
      message: 'packages_limit',
      code: 'P0001',
      details: 'Tu plan permite 3 paquetes.',
    });

    const team = await ctx
      .http()
      .post('/clients/photo/team')
      .set(as(owner))
      .send({ name: 'Ana' });
    expect(team.body.message).toBe('team_requires_ultra');
    const gal = await ctx
      .http()
      .post('/clients/photo/galleries')
      .set(as(owner))
      .send({ gallery_code: 'a', pin: '1234', client_name: 'x', title: 't' });
    expect(gal.body.message).toBe('galleries_requires_pro');

    await setPlan('pro');
    for (let i = 0; i < 5; i++) {
      await ctx
        .http()
        .post('/clients/photo/galleries')
        .set(as(owner))
        .send({
          gallery_code: ` g${i} `,
          pin: ' 1234 ',
          client_name: 'x',
          title: 't',
        })
        .expect(201);
    }
    const sixth = await ctx
      .http()
      .post('/clients/photo/galleries')
      .set(as(owner))
      .send({ gallery_code: 'g9', pin: '1234', client_name: 'x', title: 't' });
    expect(sixth.body.message).toBe('galleries_limit');
    expect(
      await ctx.db.photoGallery.findFirstOrThrow({
        where: { gallery_code: 'G0' },
      }),
    ).toMatchObject({ pin: '1234' });
  });

  it('book_photo_session: franjas, anticipación, paralelo, total con depósito, aviso y cancelación', async () => {
    const pkg = await newPackage();
    expect(pkg.name).toBe('Retrato');
    const date = weekday();
    const book = (body: object = {}) =>
      ctx
        .http()
        .post(`/clients/photo/${pid}/bookings`)
        .send({
          packageId: pkg.id,
          date,
          start: '10:00',
          name: 'Eva',
          phone: '099',
          ...body,
        })
        .expect(200);

    expect((await book({ start: '10:30' })).body).toEqual({
      ok: false,
      error: 'bad_slot',
    });
    expect((await book({ start: '17:30' })).body).toEqual({
      ok: false,
      error: 'outside_hours',
    });
    expect((await book({ start: undefined })).body).toEqual({
      ok: false,
      error: 'time_required',
    });

    const ok = await book();
    expect(ok.body).toMatchObject({
      ok: true,
      start_time: '10:00',
      end_time: '11:00',
      total: 100,
      deposit_required: 30,
      full_day: false,
    });
    expect((await book({ phone: '088' })).body).toEqual({
      ok: false,
      error: 'slot_taken',
    });
    await setPlan('ultra', { parallelSessions: 2 });
    expect((await book({ phone: '088' })).body).toMatchObject({ ok: true });

    const [, m, d] = date.split('-');
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: pid } }),
    ).toMatchObject({
      title: 'Nueva reserva de sesión 📸',
      body: `Eva · Retrato · ${d}/${m} 10:00`,
    });

    const avail = await ctx
      .http()
      .get(`/clients/photo/${pid}/availability`)
      .query({ from: localDate(0), to: localDate(30) });
    expect(avail.body.bookings).toEqual([
      { date, start: 600, end: 660 },
      { date, start: 600, end: 660 },
    ]);

    // Carga manual del dueño: el trigger calcula los minutos y el código, y no avisa.
    const manual = await ctx
      .http()
      .post('/clients/photo/bookings')
      .set(as(owner))
      .send({
        package_name: 'Boda',
        session_date: date,
        start_time: '15:00',
        end_time: '17:30',
        customer_name: 'X',
        status: 'confirmada',
      })
      .expect(201);
    expect(manual.body).toMatchObject({ start_min: 900, end_min: 1050 });
    expect(manual.body.confirmation_code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const moved = await ctx
      .http()
      .patch(`/clients/photo/bookings/${manual.body.id}`)
      .set(as(owner))
      .send({ full_day: true })
      .expect(200);
    expect(moved.body).toMatchObject({ start_min: 0, end_min: 1439 });
    expect(await ctx.db.notification.count({ where: { user_id: pid } })).toBe(
      2,
    );

    const st = await ctx
      .http()
      .get(`/clients/photo/${pid}/bookings/status`)
      .query({ code: ok.body.confirmation_code });
    expect(st.body).toMatchObject({
      found: true,
      session_date: date,
      total: 100,
    });
    expect(
      (
        await ctx
          .http()
          .get(`/clients/photo/${pid}/bookings/status`)
          .query({ code: '%' })
      ).body,
    ).toEqual({ found: false });
    expect(
      (
        await ctx
          .http()
          .post(`/clients/photo/${pid}/bookings/cancel`)
          .send({ code: ok.body.confirmation_code })
      ).body,
    ).toEqual({ ok: true });
  });

  it('cotización, galería con PIN, bloqueo por intentos y favoritas con aviso', async () => {
    const q = await ctx
      .http()
      .post(`/clients/photo/${pid}/quotes`)
      .send({
        name: 'Lu',
        email: 'lu@x.ec',
        sessionType: 'Boda',
        eventDate: localDate(400),
      })
      .expect(200);
    expect(q.body.quote_code).toMatch(/^Q-[A-HJ-NP-Z2-9]{5}$/);
    expect(
      (
        await ctx
          .http()
          .post(`/clients/photo/${pid}/quotes`)
          .send({ name: 'Lu', email: 'malo' })
      ).body,
    ).toEqual({
      ok: false,
      error: 'email_invalid',
    });
    expect(
      (
        await ctx
          .http()
          .get(`/clients/photo/${pid}/quotes/status`)
          .query({ code: q.body.quote_code })
      ).body,
    ).toMatchObject({
      found: true,
      session_type: 'Boda',
      event_date: localDate(400),
    });

    await ctx
      .http()
      .post('/clients/photo/galleries')
      .set(as(owner))
      .send({
        gallery_code: 'boda1',
        pin: 'AbCd',
        client_name: 'Lu',
        title: 'Boda',
        photos: [{ id: 'p1' }, { id: 'p2' }],
        favorites_limit: 1,
      })
      .expect(201);
    const open = (pin: string) =>
      ctx
        .http()
        .post(`/clients/photo/${pid}/galleries/open`)
        .send({ code: 'BODA1', pin })
        .expect(200);
    expect((await open('%')).body).toEqual({ ok: false, error: 'invalid' });
    const g = await open('abcd');
    expect(g.body).toMatchObject({
      ok: true,
      title: 'Boda',
      photos: [{ id: 'p1' }, { id: 'p2' }],
    });

    const fav = (favorites: unknown, send = false) =>
      ctx
        .http()
        .post(`/clients/photo/${pid}/galleries/favorites`)
        .send({ code: 'boda1', pin: 'abcd', favorites, send })
        .expect(200);
    expect((await fav(['p1', 'p2'])).body).toEqual({
      ok: false,
      error: 'limit_exceeded',
      limit: 1,
    });
    expect((await fav(['p2', 'p2', 'zz'], true)).body).toEqual({
      ok: true,
      count: 1,
      sent: true,
    });
    expect(
      await ctx.db.notification.findFirstOrThrow({
        where: { user_id: pid, title: 'Tu cliente eligió sus fotos 💛' },
      }),
    ).toMatchObject({
      body: 'Lu envió 1 favoritas de «Boda»',
    });

    for (let i = 0; i < 7; i++) await open('0000');
    expect((await open('abcd')).body).toEqual({ ok: false, error: 'locked' });
  });

  it('get_photo_insights (solo ULTRA)', async () => {
    const pkg = await newPackage();
    await ctx
      .http()
      .post(`/clients/photo/${pid}/bookings`)
      .send({
        packageId: pkg.id,
        date: weekday(),
        start: '09:00',
        name: 'A',
        phone: '1',
      })
      .expect(200);
    const res = await ctx
      .http()
      .get('/clients/photo/insights')
      .set(as(owner))
      .expect(200);
    expect(res.body).toMatchObject({
      ok: true,
      upcoming: 1,
      pending_bookings: 1,
      deposits_pending: 30,
    });
    expect(res.body.by_month).toHaveLength(6);
    await setPlan('pro');
    expect(
      (await ctx.http().get('/clients/photo/insights').set(as(owner))).body,
    ).toEqual({ ok: false, error: 'plan_required' });
  });
});
