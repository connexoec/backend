import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

/** Paridad con las RPC de sublimados e inmobiliaria y sus tablas del dueño. */
describe('Clients · sublimados e inmobiliaria (e2e)', () => {
  let ctx: ClientsTestContext;
  let bid: string;
  let owner: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    bid = await insertAuthUser(ctx.db, { email: 'negocio@x.ec' });
    owner = await accessToken(ctx, 'negocio@x.ec');
  });

  it('place_sublima_order: validaciones, código, cliente S-XXXX y aviso', async () => {
    const noContact = await ctx
      .http()
      .post(`/clients/sublima/${bid}/orders`)
      .send({ items: [{ a: 1 }] });
    expect(noContact.status).toBe(400);
    expect(noContact.body.message).toBe('Debes proporcionar teléfono o email');
    const noItems = await ctx
      .http()
      .post(`/clients/sublima/${bid}/orders`)
      .send({ clientPhone: '099' });
    expect(noItems.body.message).toBe('Agrega al menos un artículo al pedido');
    const ghost = await ctx
      .http()
      .post('/clients/sublima/00000000-0000-4000-8000-000000000000/orders')
      .send({ clientPhone: '099', otherItems: 'gorras' });
    expect(ghost.body.message).toBe('Negocio no encontrado');

    const res = await ctx
      .http()
      .post(`/clients/sublima/${bid}/orders`)
      .send({
        clientName: 'Eva',
        clientPhone: '099',
        clientCompany: 'ACME',
        otherItems: 'gorras',
        estimatedTotal: 50,
      })
      .expect(200);
    expect(res.body.tracking_code).toMatch(/^[0-9A-F]{6}$/);

    const client = await ctx.db.sublimaClient.findFirstOrThrow({
      where: { factory_profile_id: bid },
    });
    expect(client).toMatchObject({
      client_type: 'empresa',
      source: 'mayorista',
      orders_count: 1,
    });
    expect(client.member_code).toMatch(/^S-[0-9A-F]{4}$/);

    await ctx
      .http()
      .post(`/clients/sublima/${bid}/orders`)
      .send({
        clientPhone: '1',
        otherItems: 'x',
        memberCode: client.member_code!.toLowerCase(),
      })
      .expect(200);
    expect(
      (
        await ctx.db.sublimaClient.findUniqueOrThrow({
          where: { id: client.id },
        })
      ).orders_count,
    ).toBe(2);

    const st = await ctx
      .http()
      .get(`/clients/sublima/${bid}/orders/status`)
      .query({ code: res.body.tracking_code.toLowerCase() });
    expect(st.body).toMatchObject({
      found: true,
      status: 'recibido',
      code: res.body.tracking_code,
      estimated_total: 50,
    });
    expect(
      (
        await ctx
          .http()
          .get(`/clients/sublima/${bid}/orders/status`)
          .query({ code: ' ' })
      ).body,
    ).toEqual({ found: false });

    expect(
      await ctx.db.notification.count({
        where: { user_id: bid, title: 'Nuevo pedido mayorista 📦' },
      }),
    ).toBe(2);
    const mine = await ctx
      .http()
      .get('/clients/sublima/orders')
      .set(as(owner))
      .expect(200);
    expect(mine.body).toHaveLength(2);
  });

  it('club sublima y catálogo público', async () => {
    const joined = await ctx
      .http()
      .post(`/clients/sublima/${bid}/club`)
      .send({ name: 'Eva', email: 'EVA@x.ec' })
      .expect(200);
    expect(joined.body).toMatchObject({
      name: 'Eva',
      orders_count: 0,
      is_vip: false,
    });
    const member = await ctx
      .http()
      .get(`/clients/sublima/${bid}/members`)
      .query({ identifier: 'eva@X.ec' });
    expect(member.body).toMatchObject({
      found: true,
      member_code: joined.body.member_code,
      client_type: 'persona',
      email: 'eva@x.ec',
    });

    await ctx
      .http()
      .post('/clients/sublima/products')
      .set(as(owner))
      .send({ name: 'Taza' })
      .expect(201);
    expect(
      (await ctx.http().get(`/clients/sublima/${bid}/products`).expect(200))
        .body,
    ).toHaveLength(1);
  });

  it('place_realty_request: agente por usuario, código, cliente R-XXXX, estado y aviso', async () => {
    const agent = await ctx
      .http()
      .post('/clients/realty/agents')
      .set(as(owner))
      .send({ name: 'Lu', agent_username: 'lu', is_active: true })
      .expect(201);
    const prop = await ctx
      .http()
      .post('/clients/realty/properties')
      .set(as(owner))
      .send({ title: 'Casa' })
      .expect(201);

    expect(
      (
        await ctx
          .http()
          .get(`/clients/realty/${bid}/agents`)
          .query({ username: ' LU ' })
      ).body,
    ).toEqual([{ id: agent.body.id, name: 'Lu', phone_whatsapp: null }]);

    const res = await ctx
      .http()
      .post(`/clients/realty/${bid}/requests`)
      .send({
        clientName: 'Iván',
        clientEmail: 'IVAN@x.ec',
        propertyId: prop.body.id,
        agentUsername: 'Lu',
      })
      .expect(200);
    const lead = await ctx.db.realtyLead.findUniqueOrThrow({
      where: { id: res.body.id },
    });
    expect(lead).toMatchObject({
      agent_id: agent.body.id,
      request_type: 'cotizacion',
      status: 'recibido',
    });

    const client = await ctx.db.realtyClient.findFirstOrThrow({
      where: { agency_profile_id: bid },
    });
    expect(client).toMatchObject({
      email: 'ivan@x.ec',
      visits: 1,
      source: 'cotizacion',
    });
    expect(client.member_code).toMatch(/^R-[0-9A-F]{4}$/);

    const st = await ctx
      .http()
      .get(`/clients/realty/${bid}/requests/status`)
      .query({ code: res.body.tracking_code });
    expect(st.body).toMatchObject({
      found: true,
      property_title: 'Casa',
      agent_name: 'Lu',
      code: res.body.tracking_code,
    });

    const joined = await ctx
      .http()
      .post(`/clients/realty/${bid}/club`)
      .send({ email: 'ivan@x.ec' })
      .expect(200);
    expect(joined.body).toMatchObject({
      member_code: client.member_code,
      visits: 1,
    });
    expect(
      (
        await ctx
          .http()
          .get(`/clients/realty/${bid}/members`)
          .query({ identifier: client.member_code })
      ).body,
    ).toMatchObject({
      found: true,
      name: 'Iván',
    });

    expect(
      await ctx.db.notification.findFirstOrThrow({ where: { user_id: bid } }),
    ).toMatchObject({ title: 'Nuevo interesado 🏠' });
    expect(
      (await ctx.http().get(`/clients/realty/${bid}/properties`)).body,
    ).toHaveLength(1);
    const noContact = await ctx
      .http()
      .post(`/clients/realty/${bid}/requests`)
      .send({ clientName: 'x' });
    expect(noContact.body.message).toBe('Debes proporcionar teléfono o email');
  });
});
