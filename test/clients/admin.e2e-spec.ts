import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  makePlatformAdmin,
  resetClientsDb,
} from '../support/clients.js';

/** Paridad con las funciones admin_*, create_user_profile, auto_confirm y delete_user_complete. */
describe('Clients · administración de plataforma (e2e)', () => {
  let ctx: ClientsTestContext;
  let superId: string;
  let superToken: string;
  let welcomeToken: string;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    superId = await insertAuthUser(ctx.db, { email: 'super@connexo.ec' });
    await makePlatformAdmin(ctx.db, superId, 'super_admin');
    superToken = await accessToken(ctx, 'super@connexo.ec');
    ctx.mail.sent.length = 0;
  });

  it('get_my_admin_role', async () => {
    const me = await ctx
      .http()
      .get('/clients/admin/me')
      .set(as(superToken))
      .expect(200);
    expect(me.body).toEqual({
      is_admin: true,
      role: 'super_admin',
      is_active: true,
    });

    await insertAuthUser(ctx.db, { email: 'cliente@x.ec' });
    const client = await accessToken(ctx, 'cliente@x.ec');
    const plain = await ctx
      .http()
      .get('/clients/admin/me')
      .set(as(client))
      .expect(200);
    expect(plain.body).toEqual({
      is_admin: false,
      role: null,
      is_active: false,
    });
  });

  it('alta de cliente: cuenta + perfil por defecto (handle_new_user), perfil, confirmación y login', async () => {
    const created = await ctx
      .http()
      .post('/clients/admin/users')
      .set(as(superToken))
      .send({ email: ' Nuevo@Negocio.ec ', password: 'clave-segura' })
      .expect(201);
    const userId = created.body.user.id;
    expect(created.body.user).toMatchObject({
      email: 'nuevo@negocio.ec',
      identities: [{ provider: 'email' }],
    });

    // Correo "Confirm sign up" con el enlace de un solo uso.
    expect(ctx.mail.sent).toHaveLength(1);
    expect(ctx.mail.sent[0]).toMatchObject({
      to: 'nuevo@negocio.ec',
      subject: 'Confirm Your Signup',
    });
    expect(ctx.mail.sent[0].html).toContain('Email: </span>nuevo@negocio.ec');
    const signupLink = /#signup_token=([^&"]+)&amp;type=signup/.exec(
      ctx.mail.sent[0].html,
    );
    expect(signupLink).not.toBeNull();
    welcomeToken = decodeURIComponent(signupLink![1]);

    const defaults = await ctx.db.profile.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(defaults).toMatchObject({
      username: 'nuevo',
      displayName: 'nuevo',
      plan: 'free',
      theme: 'default',
      location: 'EC',
    });

    // Sin confirmar todavía: igual que signUp.
    const early = await ctx
      .http()
      .post('/clients/auth/token')
      .send({ email: 'nuevo@negocio.ec', password: 'clave-segura' });
    expect(early.body.message).toBe('Email not confirmed');

    await ctx
      .http()
      .put(`/clients/admin/users/${userId}/profile`)
      .set(as(superToken))
      .send({
        email: 'nuevo@negocio.ec',
        username: 'mi-negocio',
        displayName: 'Mi Negocio',
        plan: 'pro',
        theme: 'gastro',
        location: 'VE',
      })
      .expect(204);
    await ctx
      .http()
      .post(`/clients/admin/users/${userId}/confirm`)
      .set(as(superToken))
      .expect(204);

    await accessToken(ctx, 'nuevo@negocio.ec', 'clave-segura');

    // "Ingresar a mi panel →" inicia sesión con el enlace (una sola vez).
    const viaLink = await ctx
      .http()
      .post('/clients/auth/verify')
      .send({ token: welcomeToken, type: 'signup' })
      .expect(200);
    expect(viaLink.body.user.id).toBe(userId);
    await ctx
      .http()
      .post('/clients/auth/verify')
      .send({ token: welcomeToken, type: 'signup' })
      .expect(401);
    expect(
      await ctx.db.profile.findUniqueOrThrow({ where: { id: userId } }),
    ).toMatchObject({
      username: 'mi-negocio',
      displayName: 'Mi Negocio',
      plan: 'pro',
      theme: 'gastro',
      location: 'VE',
    });

    const dup = await ctx
      .http()
      .post('/clients/admin/users')
      .set(as(superToken))
      .send({ email: 'nuevo@negocio.ec', password: 'otra-clave' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe(
      'Este correo ya está registrado. Usa otro email o edita el perfil existente.',
    );
  });

  it('solo administradores: mensajes de require_platform_admin / super_admin', async () => {
    const opId = await insertAuthUser(ctx.db, { email: 'op@connexo.ec' });
    await makePlatformAdmin(ctx.db, opId, 'operator');
    const op = await accessToken(ctx, 'op@connexo.ec');
    await insertAuthUser(ctx.db, { email: 'cliente@x.ec' });
    const client = await accessToken(ctx, 'cliente@x.ec');

    const denied = await ctx
      .http()
      .post('/clients/admin/users')
      .set(as(client))
      .send({ email: 'z@z.ec', password: '123456' });
    expect(denied.status).toBe(403);
    expect(denied.body.message).toBe(
      'No autorizado: se requiere una cuenta de administrador activa',
    );

    const opDenied = await ctx.http().get('/clients/admin/admins').set(as(op));
    expect(opDenied.status).toBe(403);
    expect(opDenied.body.message).toBe(
      'No autorizado: esta acción es exclusiva del Super Admin',
    );

    await ctx
      .http()
      .post('/clients/admin/users')
      .set(as(op))
      .send({ email: 'z@z.ec', password: '123456' })
      .expect(201);
    await ctx
      .http()
      .post('/clients/admin/users')
      .send({ email: 'z2@z.ec', password: '123456' })
      .expect(401);
  });

  it('operadores: alta, lista ordenada, desactivar, quitar y reglas sobre uno mismo y el Super Admin', async () => {
    const opId = await insertAuthUser(ctx.db, { email: 'op@connexo.ec' });
    await ctx
      .http()
      .post('/clients/admin/operators')
      .set(as(superToken))
      .send({ userId: opId, email: ' OP@connexo.ec ', note: 'soporte' })
      .expect(204);

    const list = await ctx
      .http()
      .get('/clients/admin/admins')
      .set(as(superToken))
      .expect(200);
    expect(list.body.map((a: { role: string }) => a.role)).toEqual([
      'super_admin',
      'operator',
    ]);
    expect(list.body[1]).toMatchObject({
      user_id: opId,
      email: 'op@connexo.ec',
      note: 'soporte',
      is_active: true,
    });
    expect(list.body[0].last_sign_in).not.toBeNull();

    await ctx
      .http()
      .patch(`/clients/admin/operators/${opId}`)
      .set(as(superToken))
      .send({ isActive: false })
      .expect(204);
    expect(
      (await ctx.db.adminUser.findUniqueOrThrow({ where: { user_id: opId } }))
        .is_active,
    ).toBe(false);

    const self = await ctx
      .http()
      .delete(`/clients/admin/operators/${superId}`)
      .set(as(superToken));
    expect(self.body.message).toBe('No puedes quitarte el rol a ti mismo');
    const promote = await ctx
      .http()
      .post('/clients/admin/operators')
      .set(as(superToken))
      .send({ userId: superId, email: 'super@connexo.ec' });
    expect(promote.body.message).toBe('Ese usuario ya es Super Admin');
    const ghost = await ctx
      .http()
      .post('/clients/admin/operators')
      .set(as(superToken))
      .send({
        userId: '00000000-0000-4000-8000-000000000000',
        email: 'x@x.ec',
      });
    expect(ghost.body.message).toBe('Ese usuario no existe en auth.users');

    await ctx
      .http()
      .delete(`/clients/admin/operators/${opId}`)
      .set(as(superToken))
      .expect(204);
    expect(await ctx.db.adminUser.count({ where: { user_id: opId } })).toBe(0);
  });

  it('admin_set_user_password y delete_user_complete', async () => {
    const clientId = await insertAuthUser(ctx.db, { email: 'cliente@x.ec' });
    const opId = await insertAuthUser(ctx.db, { email: 'op@connexo.ec' });
    await makePlatformAdmin(ctx.db, opId, 'operator');

    const short = await ctx
      .http()
      .put(`/clients/admin/users/${clientId}/password`)
      .set(as(superToken))
      .send({ password: '123' });
    expect(short.body.message).toBe(
      'La contraseña debe tener al menos 6 caracteres',
    );
    const other = await ctx
      .http()
      .put(`/clients/admin/users/${opId}/password`)
      .set(as(superToken))
      .send({ password: '123456' });
    expect(other.body.message).toBe(
      'No puedes cambiar la contraseña de otro administrador',
    );

    await ctx
      .http()
      .put(`/clients/admin/users/${clientId}/password`)
      .set(as(superToken))
      .send({ password: 'nueva123' })
      .expect(204);
    await accessToken(ctx, 'cliente@x.ec', 'nueva123');

    const delAdmin = await ctx
      .http()
      .delete(`/clients/admin/users/${opId}`)
      .set(as(superToken));
    expect(delAdmin.body.message).toBe(
      'Ese usuario es un administrador. Quítale el rol antes de eliminarlo.',
    );
    const delSelf = await ctx
      .http()
      .delete(`/clients/admin/users/${superId}`)
      .set(as(superToken));
    expect(delSelf.body.message).toBe(
      'No puedes eliminar tu propia cuenta desde aquí',
    );

    await ctx
      .http()
      .delete(`/clients/admin/users/${clientId}`)
      .set(as(superToken))
      .expect(204);
    expect(await ctx.db.authUser.count({ where: { id: clientId } })).toBe(0);
    expect(await ctx.db.profile.count({ where: { id: clientId } })).toBe(0);
  });

  it('log_admin_event: valida el tipo, recorta campos y guarda al actor', async () => {
    const bad = await ctx
      .http()
      .post('/clients/admin/events')
      .set(as(superToken))
      .send({ eventType: 'otro' });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toBe('event_type invalido: otro');

    const res = await ctx
      .http()
      .post('/clients/admin/events')
      .set(as(superToken))
      .send({
        eventType: 'PROFILE_CREATED',
        targetEmail: 'x'.repeat(300),
        plan: 'pro',
        trialDays: 7,
      })
      .expect(201);
    const event = await ctx.db.adminEvent.findUniqueOrThrow({
      where: { id: res.body.id },
    });
    expect(event).toMatchObject({
      event_type: 'profile_created',
      actor_id: superId,
      actor_email: 'super@connexo.ec',
      plan: 'pro',
      trial_days: 7,
    });
    expect(event.target_email).toHaveLength(200);
  });

  it('el enlace de bienvenida confirma el correo si aún no lo estaba', async () => {
    const created = await ctx
      .http()
      .post('/clients/admin/users')
      .set(as(superToken))
      .send({ email: 'link@x.ec', password: 'clave-segura' })
      .expect(201);
    const token = decodeURIComponent(
      /#signup_token=([^&"]+)&amp;type=signup/.exec(ctx.mail.sent[0].html)![1],
    );
    await ctx
      .http()
      .post('/clients/auth/verify')
      .send({ token, type: 'signup' })
      .expect(200);
    const user = await ctx.db.authUser.findUniqueOrThrow({
      where: { id: created.body.user.id },
    });
    expect(user.email_confirmed_at).not.toBeNull();
    await accessToken(ctx, 'link@x.ec', 'clave-segura');
  });
});
