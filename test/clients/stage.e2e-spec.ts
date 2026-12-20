import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

/** Fecha local de Guayaquil dentro de `days` días ('YYYY-MM-DD'). */
const localDate = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(
    new Date(Date.now() + days * 86_400_000),
  );
const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Paridad con las RPC de stage (clases con reserva y fan base). */
describe('Clients · stage (e2e)', () => {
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
    sid = await insertAuthUser(ctx.db, { email: 'academia@x.ec' });
    owner = await accessToken(ctx, 'academia@x.ec');
  });

  const setProfile = (data: { plan?: string; stage_settings?: object }) =>
    ctx.db.profile.upsert({
      where: { id: sid },
      create: { id: sid, ...data },
      update: data,
    });

  it('join_stage_fanbase: exige contacto, aviso al artista y el dueño no da de alta', async () => {
    const none = await ctx
      .http()
      .post(`/clients/stage/${sid}/fans`)
      .send({ name: 'X' });
    expect(none.body.message).toBe('Debes proporcionar email o teléfono');
    const ghost = await ctx
      .http()
      .post('/clients/stage/00000000-0000-4000-8000-000000000000/fans')
      .send({ phone: '1' });
    expect(ghost.body.message).toBe('Artista no encontrado');

    const res = await ctx
      .http()
      .post(`/clients/stage/${sid}/fans`)
      .send({ name: ' Lía ', phone: '099' })
      .expect(201);
    expect(
      await ctx.db.stageFan.findUniqueOrThrow({ where: { id: res.body.id } }),
    ).toMatchObject({ name: 'Lía' });
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: sid } }),
    ).toMatchObject({ title: 'Nuevo fan 🎤' });
    expect(
      (await ctx.http().get('/clients/stage/fans').set(as(owner))).body,
    ).toHaveLength(1);
    await ctx
      .http()
      .post('/clients/stage/fans')
      .set(as(owner))
      .send({})
      .expect(405);
  });

  it('book_stage_class: plan ultra, día, cupo, duplicado, código, estado y cancelación', async () => {
    const date = localDate(2);
    const classes = await ctx
      .http()
      .post('/clients/stage/classes')
      .set(as(owner))
      .send([
        {
          name: 'Salsa',
          day_of_week: dow(date),
          start_time: '19:00',
          capacity: 1,
          teacher_name: 'Rita',
        },
        {
          name: 'Tango',
          day_of_week: (dow(date) + 1) % 7,
          start_time: '20:00',
        },
      ])
      .expect(201);
    expect(classes.body).toHaveLength(2);
    const classId = classes.body[0].id;
    const book = (body: object = {}) =>
      ctx
        .http()
        .post(`/clients/stage/${sid}/bookings`)
        .send({ classId, date, name: 'Ana', phone: '099', ...body })
        .expect(200);

    await setProfile({ plan: 'pro' });
    expect((await book()).body).toEqual({
      ok: false,
      error: 'booking_unavailable',
    });
    await setProfile({ plan: 'ULTRA', stage_settings: {} });
    expect((await book({ phone: '', email: '' })).body).toEqual({
      ok: false,
      error: 'contact_required',
    });
    expect((await book({ date: localDate(30) })).body).toEqual({
      ok: false,
      error: 'date_out_of_range',
    });
    expect((await book({ classId: classes.body[1].id })).body).toEqual({
      ok: false,
      error: 'wrong_day',
    });

    const ok = await book();
    expect(ok.body).toMatchObject({
      ok: true,
      class_name: 'Salsa',
      class_date: date,
      start_time: '19:00',
      teacher_name: 'Rita',
    });
    expect(ok.body.confirmation_code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect((await book()).body).toEqual({ ok: false, error: 'already_booked' });
    expect((await book({ phone: '088' })).body).toEqual({
      ok: false,
      error: 'class_full',
    });

    const [, m, d] = date.split('-');
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: sid } }),
    ).toMatchObject({
      title: 'Nueva reserva de clase 🎶',
      body: `Ana · Salsa · ${d}/${m} 19:00`,
    });

    const avail = await ctx
      .http()
      .get(`/clients/stage/${sid}/classes/availability`)
      .query({ from: localDate(0), to: localDate(7) });
    expect(avail.body).toEqual({ booked: { [`${classId}|${date}`]: 1 } });
    const st = await ctx
      .http()
      .get(`/clients/stage/${sid}/bookings/status`)
      .query({ code: ok.body.confirmation_code.toLowerCase() });
    expect(st.body).toMatchObject({
      found: true,
      status: 'reservada',
      class_date: date,
    });

    const day = await ctx
      .http()
      .get('/clients/stage/bookings')
      .query({ class_date: date })
      .set(as(owner))
      .expect(200);
    expect(day.body).toHaveLength(1);

    await setProfile({ stage_settings: { cancelHours: 168 } });
    const late = await ctx
      .http()
      .post(`/clients/stage/${sid}/bookings/cancel`)
      .send({ code: ok.body.confirmation_code });
    expect(late.body).toEqual({ ok: false, error: 'too_late', hours: 168 });
    await setProfile({ stage_settings: {} });
    expect(
      (
        await ctx
          .http()
          .post(`/clients/stage/${sid}/bookings/cancel`)
          .send({ code: ok.body.confirmation_code })
      ).body,
    ).toEqual({ ok: true });
    expect(
      (
        await ctx
          .http()
          .post(`/clients/stage/${sid}/bookings/cancel`)
          .send({ code: ok.body.confirmation_code })
      ).body,
    ).toEqual({
      ok: false,
      error: 'not_cancellable',
    });
    expect(
      (await ctx.http().get(`/clients/stage/${sid}/classes`)).body,
    ).toHaveLength(2);
  });
});
