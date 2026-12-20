import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  eventually,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

/** Links, contactos, reseñas y analítica (submit_lead, submit_testimonial, track_*). */
describe('Clients · links, contactos, reseñas y analítica (e2e)', () => {
  let ctx: ClientsTestContext;
  let ownerId: string;
  let owner: string;
  let otherId: string;
  let other: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    ctx.push.sent.length = 0;
    ownerId = await insertAuthUser(ctx.db, { email: 'dueno@x.ec' });
    owner = await accessToken(ctx, 'dueno@x.ec');
    otherId = await insertAuthUser(ctx.db, { email: 'otro@x.ec' });
    other = await accessToken(ctx, 'otro@x.ec');
  });

  it('links: CRUD del dueño, lectura pública y aislamiento entre cuentas', async () => {
    const created = await ctx
      .http()
      .post('/clients/links')
      .set(as(owner))
      .send({
        title: 'Instagram',
        url: 'https://ig.com/x',
        order: 1,
        userId: ownerId,
      })
      .expect(201);
    expect(created.body).toMatchObject({
      userId: ownerId,
      title: 'Instagram',
      isActive: true,
    });

    const forged = await ctx
      .http()
      .post('/clients/links')
      .set(as(owner))
      .send({ title: 'x', url: 'https://x', userId: otherId });
    expect(forged.status).toBe(403);
    expect(forged.body.message).toBe(
      'new row violates row-level security policy for table "links"',
    );

    const pub = await ctx
      .http()
      .get('/clients/links')
      .query({ userId: ownerId })
      .expect(200);
    expect(pub.body).toHaveLength(1);

    await ctx
      .http()
      .patch(`/clients/links/${created.body.id}`)
      .set(as(other))
      .send({ title: 'robado' })
      .expect(404);
    await ctx
      .http()
      .delete(`/clients/links/${created.body.id}`)
      .set(as(other))
      .expect(204);
    expect(await ctx.db.link.count()).toBe(1);

    const upd = await ctx
      .http()
      .patch(`/clients/links/${created.body.id}`)
      .set(as(owner))
      .send({ isActive: false })
      .expect(200);
    expect(upd.body.isActive).toBe(false);
    await ctx
      .http()
      .delete(`/clients/links/${created.body.id}`)
      .set(as(owner))
      .expect(204);
    expect(await ctx.db.link.count()).toBe(0);
  });

  it('submit_lead: validaciones, límite por hora, aviso y push al dueño', async () => {
    const submit = (body: object) =>
      ctx
        .http()
        .post('/clients/leads/submit')
        .send({ ownerId, ...body })
        .expect(200);

    expect((await submit({ name: 'A', email: 'a@b.co' })).body).toEqual({
      ok: false,
      error: 'nombre_corto',
    });
    expect((await submit({ name: 'Ana', email: 'malo' })).body).toEqual({
      ok: false,
      error: 'email_invalido',
    });
    expect(
      (
        await ctx.http().post('/clients/leads/submit').send({
          ownerId: '00000000-0000-4000-8000-000000000000',
          name: 'Ana',
          email: 'a@b.co',
        })
      ).body,
    ).toEqual({ ok: false, error: 'perfil_no_encontrado' });

    expect(
      (await submit({ name: ' Ana ', email: ' ANA@B.CO ', phone: '099' })).body,
    ).toEqual({ ok: true });
    const lead = await ctx.db.lead.findFirstOrThrow();
    expect(lead).toMatchObject({
      userId: ownerId,
      name: 'Ana',
      email: 'ana@b.co',
      phone: '099',
    });

    const notice = await ctx.db.notification.findFirstOrThrow({
      where: { user_id: ownerId },
    });
    expect(notice).toMatchObject({
      type: 'lead',
      title: 'Nuevo contacto 🤝',
      body: 'Alguien dejó sus datos en tu perfil.',
      url: '?tab=contacts',
      data: { id: lead.id },
    });

    await ctx
      .http()
      .put('/clients/push/subscriptions')
      .set(as(owner))
      .send({ endpoint: 'https://push.test/1', p256dh: 'k', auth: 'a' })
      .expect(204);
    await submit({ name: 'Beto', email: 'b@b.co' });
    await eventually(() => expect(ctx.push.sent).toHaveLength(1));
    expect(ctx.push.sent[0].payload).toMatchObject({
      title: 'Nuevo contacto 🤝',
      url: '?tab=contacts',
    });

    for (let i = 0; i < 8; i++)
      await submit({ name: `Lead ${i}`, email: `l${i}@b.co` });
    expect((await submit({ name: 'Uno más', email: 'x@b.co' })).body).toEqual({
      ok: false,
      error: 'demasiados_envios',
    });

    const mine = await ctx
      .http()
      .get('/clients/leads')
      .set(as(owner))
      .expect(200);
    expect(mine.body).toHaveLength(10);
    expect(
      (await ctx.http().get('/clients/leads').set(as(other))).body,
    ).toEqual([]);

    const upd = await ctx
      .http()
      .patch(`/clients/leads/${lead.id}`)
      .set(as(owner))
      .send({ name: 'Ana|3|C1' })
      .expect(200);
    expect(upd.body.name).toBe('Ana|3|C1');
    await ctx
      .http()
      .delete(`/clients/leads/${lead.id}`)
      .set(as(owner))
      .expect(204);
  });

  it('submit_testimonial: validaciones, aviso y borrado del dueño', async () => {
    const submit = (body: object) =>
      ctx
        .http()
        .post('/clients/testimonials/submit')
        .send({ ownerId, ...body })
        .expect(200);
    expect((await submit({ quote: 'corto', author: 'Ana' })).body).toEqual({
      ok: false,
      error: 'texto_corto',
    });
    expect(
      (await submit({ quote: 'Excelente servicio', author: 'A' })).body,
    ).toEqual({ ok: false, error: 'nombre_corto' });

    const ok = await submit({
      quote: 'Excelente servicio',
      author: 'Ana',
      authorTitle: '  ',
    });
    expect(ok.body).toEqual({ ok: true, id: expect.any(String) });
    expect(
      await ctx.db.pendingTestimonial.findUniqueOrThrow({
        where: { id: ok.body.id },
      }),
    ).toMatchObject({ authorTitle: null });
    expect(
      await ctx.db.notification.findFirstOrThrow({
        where: { user_id: ownerId },
      }),
    ).toMatchObject({
      type: 'testimonial',
      title: 'Nueva reseña ⭐',
      url: '?tab=appearance',
    });

    const pending = await ctx
      .http()
      .get('/clients/testimonials/pending')
      .set(as(owner))
      .expect(200);
    expect(pending.body).toHaveLength(1);
    await ctx
      .http()
      .delete(`/clients/testimonials/pending/${ok.body.id}`)
      .set(as(owner))
      .expect(204);
    expect(await ctx.db.pendingTestimonial.count()).toBe(0);
  });

  it('analítica: visitas sin repetir en 30 min, el dueño no cuenta, clics y resumen', async () => {
    const link = await ctx
      .http()
      .post('/clients/links')
      .set(as(owner))
      .send({ title: 'Web', url: 'https://x.ec' })
      .expect(201);

    await ctx
      .http()
      .post('/clients/analytics/views')
      .send({ ownerId, device: 'Mobile', referrer: 'instagram', visitor: 'v1' })
      .expect(204);
    await ctx
      .http()
      .post('/clients/analytics/views')
      .send({ ownerId, device: 'mobile', visitor: 'v1' })
      .expect(204);
    await ctx
      .http()
      .post('/clients/analytics/views')
      .send({ ownerId, device: 'tablet', visitor: 'v2' })
      .expect(204);
    await ctx
      .http()
      .post('/clients/analytics/views')
      .set(as(owner))
      .send({ ownerId, visitor: 'yo' })
      .expect(204);
    await ctx
      .http()
      .post('/clients/analytics/clicks')
      .send({ ownerId, linkId: link.body.id, device: 'desktop' })
      .expect(204);
    // Un enlace de otra cuenta no cuenta.
    await ctx
      .http()
      .post('/clients/analytics/clicks')
      .send({ ownerId: otherId, linkId: link.body.id })
      .expect(204);

    expect(
      (await ctx.db.link.findUniqueOrThrow({ where: { id: link.body.id } }))
        .clickCount,
    ).toBe(1);

    const summary = await ctx
      .http()
      .get('/clients/analytics')
      .query({ ownerId })
      .set(as(owner))
      .expect(200);
    expect(summary.body).toMatchObject({
      totalViews: 2,
      totalClicks: 1,
      devices: { mobile: 1, desktop: 0 },
      referrers: expect.arrayContaining([
        { source: 'Directo', count: 1 },
        { source: 'instagram', count: 1 },
      ]),
      linkClicks: { [link.body.id]: 1 },
      tz: 'America/Guayaquil',
      days: 90,
    });
    expect(summary.body.heatmap.length).toBeGreaterThan(0);

    const badTz = await ctx
      .http()
      .get('/clients/analytics')
      .query({ ownerId, tz: 'Marte/Olympus', days: 9999 })
      .set(as(owner));
    expect(badTz.body).toMatchObject({ tz: 'America/Guayaquil', days: 365 });

    const denied = await ctx
      .http()
      .get('/clients/analytics')
      .query({ ownerId })
      .set(as(other));
    expect(denied.status).toBe(403);
    expect(denied.body.message).toBe('no_autorizado');
  });
});
