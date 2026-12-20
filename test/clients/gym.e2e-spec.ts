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

/** Paridad con las RPC del gimnasio (plantilla pública y panel). */
describe('Clients · gimnasio (e2e)', () => {
  let ctx: ClientsTestContext;
  let gid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    gid = await insertAuthUser(ctx.db, { email: 'gym@x.ec' });
    owner = await accessToken(ctx, 'gym@x.ec');
    await ctx.db.profile.upsert({
      where: { id: gid },
      create: { id: gid, plan: 'ultra' },
      update: { plan: 'ultra' },
    });
  });

  const newPlan = async (body: object = {}) =>
    (
      await ctx
        .http()
        .post('/clients/gym/plans')
        .set(as(owner))
        .send({
          name: 'Mensual',
          price: 30,
          enrollment_fee: 10,
          duration_days: 30,
          ...body,
        })
        .expect(201)
    ).body;

  it('place_gym_request: validaciones, aviso por tipo, estado con monto y límite por hora', async () => {
    const plan = await newPlan();
    const req = (body: object) =>
      ctx.http().post(`/clients/gym/${gid}/requests`).send(body).expect(200);
    expect(
      (await req({ requestType: 'x', name: 'A', phone: '1' })).body,
    ).toEqual({ ok: false, error: 'bad_type' });
    expect((await req({ name: 'A' })).body).toEqual({
      ok: false,
      error: 'contact_required',
    });

    const ok = await req({
      requestType: 'inscripcion',
      name: 'Ana',
      phone: '099',
      planId: plan.id,
    });
    expect(ok.body.tracking_code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: gid } }),
    ).toMatchObject({
      title: 'Nueva inscripción 🏋️',
      body: 'Ana · Mensual',
    });
    const st = await ctx
      .http()
      .get(`/clients/gym/${gid}/requests/status`)
      .query({ code: ok.body.tracking_code.toLowerCase() });
    expect(st.body).toMatchObject({
      found: true,
      plan_amount: 40,
      client_name: 'Ana',
      status: 'recibido',
    });

    for (let i = 0; i < 4; i++) await req({ name: 'Ana', phone: '099' });
    expect((await req({ name: 'Ana', phone: '099' })).body).toEqual({
      ok: false,
      error: 'rate_limited',
    });

    await ctx.db.profile.update({
      where: { id: gid },
      data: { gym_settings: { trialEnabled: false } },
    });
    expect((await req({ name: 'B', phone: '2' })).body).toEqual({
      ok: false,
      error: 'trial_disabled',
    });
  });

  it('panel: inscribir, check-in (sin duplicar en 5 min), congelar y renovar', async () => {
    const plan = await newPlan();
    const lead = await ctx.db.gymLead.create({
      data: { gym_profile_id: gid, tracking_code: 'ABC234', name: 'Leo' },
    });
    const today = localDate(0);

    const enrolled = await ctx
      .http()
      .post('/clients/gym/members/enroll')
      .set(as(owner))
      .send({
        name: 'Leo',
        email: 'LEO@x.ec',
        planId: plan.id,
        leadId: lead.id,
      })
      .expect(200);
    expect(enrolled.body).toMatchObject({ ok: true, start_date: today });
    expect(enrolled.body.member_code).toMatch(/^G-[A-HJ-NP-Z2-9]{4}$/);
    expect(
      await ctx.db.gymLead.findUniqueOrThrow({ where: { id: lead.id } }),
    ).toMatchObject({
      status: 'inscrito',
      member_code: enrolled.body.member_code,
    });

    const check = () =>
      ctx
        .http()
        .post('/clients/gym/checkins/register')
        .set(as(owner))
        .send({ memberCode: enrolled.body.member_code.toLowerCase() })
        .expect(200);
    expect((await check()).body).toMatchObject({
      ok: true,
      already: false,
      visits: 1,
      state: 'activo',
      days_left: 29,
    });
    expect((await check()).body).toMatchObject({
      ok: true,
      already: true,
      visits: 1,
    });
    expect(
      (
        await ctx
          .http()
          .get('/clients/gym/checkins')
          .query({ order: 'checked_at.desc' })
          .set(as(owner))
      ).body,
    ).toHaveLength(1);

    const id = enrolled.body.id;
    const freeze = (f: boolean) =>
      ctx
        .http()
        .post(`/clients/gym/members/${id}/freeze`)
        .set(as(owner))
        .send({ freeze: f })
        .expect(200);
    expect((await freeze(true)).body).toEqual({
      ok: true,
      status: 'congelado',
    });
    expect((await check()).body).toMatchObject({
      ok: false,
      error: 'congelado',
    });
    const renewFrozen = await ctx
      .http()
      .post(`/clients/gym/members/${id}/renew`)
      .set(as(owner))
      .send({})
      .expect(200);
    expect(renewFrozen.body).toEqual({ ok: false, error: 'frozen' });
    expect((await freeze(false)).body).toMatchObject({
      ok: true,
      status: 'activo',
      end_date: enrolled.body.end_date,
    });

    const renewed = await ctx
      .http()
      .post(`/clients/gym/members/${id}/renew`)
      .set(as(owner))
      .send({})
      .expect(200);
    expect(renewed.body).toEqual({
      ok: true,
      end_date: localDate(59),
      plan_name: 'Mensual',
    });

    const member = await ctx
      .http()
      .get(`/clients/gym/${gid}/members`)
      .query({ identifier: 'leo@x.ec' });
    expect(member.body).toMatchObject({
      found: true,
      state: 'activo',
      plan_price: 30,
      visits: 1,
      end_date: localDate(59),
    });
  });

  it('book_gym_class: socios, solo-socios, cupo y cancelación', async () => {
    const plan = await newPlan();
    const date = localDate(3);
    const cls = await ctx
      .http()
      .post('/clients/gym/classes')
      .set(as(owner))
      .send({
        name: 'Spinning',
        day_of_week: dow(date),
        start_time: '07:00',
        capacity: 2,
        coach_name: 'Max',
      })
      .expect(201);
    const book = (body: object = {}) =>
      ctx
        .http()
        .post(`/clients/gym/${gid}/bookings`)
        .send({
          classId: cls.body.id,
          date,
          name: 'Ana',
          phone: '099',
          ...body,
        })
        .expect(200);

    expect((await book({ memberCode: 'G-ZZZZ' })).body).toEqual({
      ok: false,
      error: 'member_not_found',
    });
    await ctx.db.profile.update({
      where: { id: gid },
      data: { gym_settings: { membersOnly: true } },
    });
    expect((await book()).body).toEqual({ ok: false, error: 'members_only' });

    const enrolled = await ctx
      .http()
      .post('/clients/gym/members/enroll')
      .set(as(owner))
      .send({ name: 'Ana', phone: '099', planId: plan.id });
    const ok = await book({ memberCode: enrolled.body.member_code });
    expect(ok.body).toMatchObject({
      ok: true,
      class_name: 'Spinning',
      coach_name: 'Max',
      class_date: date,
    });
    expect(
      (await book({ phone: '1', memberCode: enrolled.body.member_code })).body,
    ).toEqual({ ok: false, error: 'already_booked' });

    const [, m, d] = date.split('-');
    expect(
      await ctx.db.notification.findFirstOrThrow({
        where: { user_id: gid, type: 'reservation' },
      }),
    ).toMatchObject({
      title: 'Nueva reserva de clase 📅',
      body: `Ana · Spinning · ${d}/${m} 07:00`,
    });
    const avail = await ctx
      .http()
      .get(`/clients/gym/${gid}/classes/availability`)
      .query({ from: localDate(0), to: localDate(10) });
    expect(avail.body).toEqual({ booked: { [`${cls.body.id}|${date}`]: 1 } });

    const cancel = await ctx
      .http()
      .post(`/clients/gym/${gid}/bookings/cancel`)
      .send({ code: ok.body.confirmation_code })
      .expect(200);
    expect(cancel.body).toEqual({ ok: true });
    expect(
      (
        await ctx
          .http()
          .get(`/clients/gym/${gid}/bookings/status`)
          .query({ code: ok.body.confirmation_code })
      ).body,
    ).toMatchObject({
      status: 'cancelada',
    });

    const day = await ctx
      .http()
      .get('/clients/gym/bookings')
      .query({ class_date: date, order: 'start_time' })
      .set(as(owner))
      .expect(200);
    expect(day.body).toHaveLength(1);
    expect(
      (await ctx.http().get(`/clients/gym/${gid}/plans`)).body,
    ).toHaveLength(1);
  });
});
