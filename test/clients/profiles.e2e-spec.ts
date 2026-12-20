import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  makePlatformAdmin,
  resetClientsDb,
} from '../support/clients.js';

/** Paridad con las políticas RLS de profiles/subscriptions y sus RPC de admin. */
describe('Clients · perfiles y suscripciones (e2e)', () => {
  let ctx: ClientsTestContext;
  let ownerId: string;
  let owner: string;
  let admin: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    ownerId = await insertAuthUser(ctx.db, {
      email: 'dueno@x.ec',
      username: 'mi-negocio',
    });
    owner = await accessToken(ctx, 'dueno@x.ec');
    const adminId = await insertAuthUser(ctx.db, { email: 'admin@connexo.ec' });
    await makePlatformAdmin(ctx.db, adminId, 'super_admin');
    admin = await accessToken(ctx, 'admin@connexo.ec');
  });

  it('lectura pública por username, id y correo', async () => {
    await ctx.db.profile.update({
      where: { id: ownerId },
      data: { delivery_fee: 2.5, displayName: 'Mi Negocio' },
    });

    const byUser = await ctx
      .http()
      .get('/clients/profiles/by-username/mi-negocio')
      .expect(200);
    expect(byUser.body).toMatchObject({
      id: ownerId,
      username: 'mi-negocio',
      delivery_fee: 2.5,
    });

    await ctx.http().get(`/clients/profiles/${ownerId}`).expect(200);
    const missing = await ctx
      .http()
      .get('/clients/profiles/by-username/no-existe')
      .expect(404);
    expect(missing.body.message).toBe('Perfil no encontrado');

    const subs = await ctx
      .http()
      .get('/clients/profiles')
      .query({ email: 'dueno@x.ec' })
      .expect(200);
    expect(subs.body).toEqual([
      {
        username: 'mi-negocio',
        displayName: 'Mi Negocio',
        profilePhotoURL: null,
      },
    ]);
  });

  it('el dueño edita su fila: columnas inválidas → 400, username repetido → 409', async () => {
    const res = await ctx
      .http()
      .patch('/clients/profiles/me')
      .set(as(owner))
      .send({ darkMode: true, socialMedia: { ig: 'x' }, delivery_fee: 3 })
      .expect(200);
    expect(res.body).toMatchObject({
      darkMode: true,
      socialMedia: { ig: 'x' },
      delivery_fee: 3,
    });

    const bad = await ctx
      .http()
      .patch('/clients/profiles/me')
      .set(as(owner))
      .send({ no_existe: 1 });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain(
      "Could not find the 'no_existe' column of 'profiles'",
    );

    await insertAuthUser(ctx.db, { email: 'otro@x.ec', username: 'ocupado' });
    const dup = await ctx
      .http()
      .patch('/clients/profiles/me')
      .set(as(owner))
      .send({ username: 'ocupado' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe(
      'duplicate key value violates unique constraint "profiles_username_key"',
    );

    await ctx
      .http()
      .patch('/clients/profiles/me')
      .send({ darkMode: false })
      .expect(401);
  });

  it('upsert de la propia fila', async () => {
    const res = await ctx
      .http()
      .put('/clients/profiles/me')
      .set(as(owner))
      .send({ username: 'mi-negocio', sectionOrder: ['links', 'gallery'] })
      .expect(200);
    expect(res.body.sectionOrder).toEqual(['links', 'gallery']);
  });

  it('admin: listado, activar/desactivar y plan/plantilla', async () => {
    const list = await ctx
      .http()
      .get('/clients/admin/profiles')
      .set(as(admin))
      .expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toContain(ownerId);
    expect(Object.keys(list.body[0]).sort()).toEqual(
      [
        'created_at',
        'displayName',
        'email',
        'id',
        'is_active',
        'location',
        'plan',
        'theme',
        'username',
      ].sort(),
    );

    await ctx
      .http()
      .patch(`/clients/admin/profiles/${ownerId}/active`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(204);
    await ctx
      .http()
      .put(`/clients/admin/profiles/${ownerId}/plan-theme`)
      .set(as(admin))
      .send({ plan: 'ultra', theme: 'gym' })
      .expect(204);
    expect(
      await ctx.db.profile.findUniqueOrThrow({ where: { id: ownerId } }),
    ).toMatchObject({
      is_active: false,
      plan: 'ultra',
      theme: 'gym',
    });

    await ctx.http().get('/clients/admin/profiles').set(as(owner)).expect(403);
  });

  it('trial → set_user_trial → pago, y solo el dueño o un admin la ven', async () => {
    await ctx
      .http()
      .post(`/clients/admin/subscriptions/${ownerId}/trial`)
      .set(as(admin))
      .send({ sourceCampaign: ' feria ', trialDays: 30 })
      .expect(204);
    // ON CONFLICT DO NOTHING: un segundo alta no cambia nada.
    await ctx
      .http()
      .post(`/clients/admin/subscriptions/${ownerId}/trial`)
      .set(as(admin))
      .send({ trialDays: 5 })
      .expect(204);
    let sub = await ctx.db.subscription.findUniqueOrThrow({
      where: { user_id: ownerId },
    });
    expect(sub).toMatchObject({
      account_status: 'trial',
      plan_type: 'trial_6m',
      source_campaign: 'feria',
    });
    expect(sub.trial_ends_at!.getTime() - Date.now()).toBeGreaterThan(
      29 * 24 * 3600 * 1000,
    );

    const range = await ctx
      .http()
      .put(`/clients/admin/subscriptions/${ownerId}/trial`)
      .set(as(admin))
      .send({ trialDays: 800 });
    expect(range.body.message).toBe('trial_days debe estar entre 1 y 730');

    const conv = await ctx
      .http()
      .post(`/clients/admin/subscriptions/${ownerId}/convert`)
      .set(as(admin))
      .send({ planType: 'anual_pago' })
      .expect(201);
    expect(conv.body).toMatchObject({
      ok: true,
      plan_type: 'anual_pago',
      source_campaign: 'feria',
    });
    sub = await ctx.db.subscription.findUniqueOrThrow({
      where: { user_id: ownerId },
    });
    expect(sub).toMatchObject({
      account_status: 'active',
      trial_ends_at: null,
      source_campaign: 'feria',
    });

    const blocked = await ctx
      .http()
      .put(`/clients/admin/subscriptions/${ownerId}/trial`)
      .set(as(admin))
      .send({ trialDays: 10 });
    expect(blocked.body.message).toBe(
      'No se puede asignar trial a un cliente con suscripción de pago activa',
    );
    const badPlan = await ctx
      .http()
      .post(`/clients/admin/subscriptions/${ownerId}/convert`)
      .set(as(admin))
      .send({ planType: 'x' });
    expect(badPlan.body.message).toBe(
      'plan_type inválido. Usar mensual_pago o anual_pago',
    );

    const mine = await ctx
      .http()
      .get(`/clients/subscriptions/${ownerId}`)
      .set(as(owner))
      .expect(200);
    expect(mine.body.subscription.account_status).toBe('active');
    const anon = await ctx
      .http()
      .get(`/clients/subscriptions/${ownerId}`)
      .expect(200);
    expect(anon.body).toEqual({ subscription: null });
  });

  it('expire_trials vence los trials pasados y desactiva sus perfiles', async () => {
    await ctx.db.subscription.create({
      data: {
        user_id: ownerId,
        account_status: 'trial',
        trial_ends_at: new Date(Date.now() - 1000),
      },
    });
    const res = await ctx
      .http()
      .post('/clients/admin/subscriptions/expire')
      .set(as(admin))
      .expect(200);
    expect(res.body).toEqual({ count: 1 });
    expect(
      (await ctx.db.profile.findUniqueOrThrow({ where: { id: ownerId } }))
        .is_active,
    ).toBe(false);
  });
});
