import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

/** get_medical_records, get_petcare_records, get_member_plan y sus tablas del dueño. */
describe('Clients · fidelización transversal (e2e)', () => {
  let ctx: ClientsTestContext;
  let oid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    oid = await insertAuthUser(ctx.db, { email: 'vet@x.ec' });
    owner = await accessToken(ctx, 'vet@x.ec');
  });

  it('historial por código de socio, ordenado del más reciente', async () => {
    for (const [date, diagnosis] of [
      ['2026-01-10', 'Vacuna'],
      ['2026-05-02', 'Control'],
    ]) {
      await ctx
        .http()
        .post('/clients/petcare-records')
        .set(as(owner))
        .send({
          member_code: ' g-ab12 ',
          record_date: date,
          pet_name: 'Toby',
          diagnosis,
        })
        .expect(201);
    }
    const res = await ctx
      .http()
      .get(`/clients/loyalty/${oid}/petcare-records`)
      .query({ memberCode: 'G-AB12' })
      .expect(200);
    expect(res.body.map((r: { diagnosis: string }) => r.diagnosis)).toEqual([
      'Control',
      'Vacuna',
    ]);
    expect(res.body[0]).toMatchObject({
      record_date: '2026-05-02',
      pet_name: 'Toby',
    });
    expect(
      (
        await ctx
          .http()
          .get(`/clients/loyalty/${oid}/medical-records`)
          .query({ memberCode: 'G-AB12' })
      ).body,
    ).toEqual([]);
  });

  it('get_member_plan: busca al socio por código, correo o teléfono y suma sus planes', async () => {
    const client = await ctx.db.barberClient.create({
      data: {
        barber_id: oid,
        name: 'Dani',
        phone: '099-123',
        member_code: 'B-XYZW',
      },
    });
    const plan = (body: object) =>
      ctx
        .http()
        .post('/clients/member-plans')
        .set(as(owner))
        .send({
          system: 'barber',
          client_id: client.id,
          plan_period: 'mensual',
          ...body,
        })
        .expect(201);
    const q = (identifier: string, system = 'barber') =>
      ctx
        .http()
        .get(`/clients/loyalty/${oid}/member-plan`)
        .query({ identifier, system })
        .expect(200);

    expect((await q('b-xyzw')).body).toEqual({ found: true, has_plan: false });
    await plan({ plan_name: 'Cortes', plan_total: 40, plan_paid: 40 });
    await plan({
      plan_name: 'Barba',
      plan_total: 30,
      plan_paid: 10,
      installments_total: 3,
      installments_paid: 1,
    });

    const res = await q('(099) 123');
    expect(res.body).toMatchObject({
      found: true,
      has_plan: true,
      plan_count: 2,
      plan_total: 70,
      plan_paid: 50,
      amount_due: 20,
      installments_total: 3,
      settled: false,
    });
    expect(res.body.plans.map((p: { name: string }) => p.name)).toEqual([
      'Barba',
      'Cortes',
    ]);
    expect((await q('b-xyzw', 'otro')).body).toEqual({ found: false });
  });
});
