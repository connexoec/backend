import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

/** Paridad con Supabase Auth (GoTrue) tal como lo usa la app de clients. */
describe('Clients · auth (e2e)', () => {
  let ctx: ClientsTestContext;

  beforeAll(async () => {
    ctx = await createClientsApp();
  });
  afterAll(() => ctx.app.close());
  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    ctx.mail.sent.length = 0;
  });

  const signIn = (email: string, password: string) =>
    ctx.http().post('/clients/auth/token').send({ email, password });

  it('signInWithPassword devuelve una sesión con la forma de Supabase (hash pgcrypto)', async () => {
    const id = await insertAuthUser(ctx.db, { email: 'ana@negocio.ec' });

    const res = await signIn('ANA@negocio.ec', 'secreto123').expect(200);

    expect(res.body).toMatchObject({
      token_type: 'bearer',
      expires_in: 3600,
      access_token: expect.any(String),
      refresh_token: expect.any(String),
      user: {
        id,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'ana@negocio.ec',
        identities: [{ provider: 'email', identity_id: id }],
      },
    });
    expect(res.body.expires_at).toBeGreaterThan(Date.now() / 1000);
    const stored = await ctx.db.authUser.findUniqueOrThrow({ where: { id } });
    expect(stored.last_sign_in_at).not.toBeNull();
  });

  it('mensajes de GoTrue: credenciales inválidas y correo sin confirmar', async () => {
    await insertAuthUser(ctx.db, { email: 'a@x.ec' });
    await insertAuthUser(ctx.db, { email: 'b@x.ec', confirmed: false });

    const bad = await signIn('a@x.ec', 'mala').expect(400);
    expect(bad.body.message).toBe('Invalid login credentials');
    const missing = await signIn('nadie@x.ec', 'x').expect(400);
    expect(missing.body.message).toBe('Invalid login credentials');
    const unconfirmed = await signIn('b@x.ec', 'secreto123').expect(400);
    expect(unconfirmed.body.message).toBe('Email not confirmed');
  });

  it('el correo se compara exacto: `_` y `%` no son comodines', async () => {
    await insertAuthUser(ctx.db, { email: 'ana.paz@x.ec' });
    const wildcard = await signIn('ana_paz@x.ec', 'secreto123').expect(400);
    expect(wildcard.body.message).toBe('Invalid login credentials');
  });

  it('refresh rota el token: el viejo deja de servir; logout lo revoca', async () => {
    await insertAuthUser(ctx.db, { email: 'r@x.ec' });
    const { body: s1 } = await signIn('r@x.ec', 'secreto123').expect(200);

    const { body: s2 } = await ctx
      .http()
      .post('/clients/auth/refresh')
      .send({ refresh_token: s1.refresh_token })
      .expect(200);
    expect(s2.refresh_token).not.toBe(s1.refresh_token);

    const reuse = await ctx
      .http()
      .post('/clients/auth/refresh')
      .send({ refresh_token: s1.refresh_token });
    expect(reuse.status).toBe(400);
    expect(reuse.body.message).toBe(
      'Invalid Refresh Token: Refresh Token Not Found',
    );

    await ctx
      .http()
      .post('/clients/auth/logout')
      .send({ refresh_token: s2.refresh_token })
      .expect(204);
    await ctx
      .http()
      .post('/clients/auth/refresh')
      .send({ refresh_token: s2.refresh_token })
      .expect(400);
  });

  it('getUser y updateUser({ password }) con las validaciones de GoTrue', async () => {
    await insertAuthUser(ctx.db, { email: 'u@x.ec' });
    const token = await accessToken(ctx, 'u@x.ec');
    const auth = { Authorization: `Bearer ${token}` };

    const me = await ctx.http().get('/clients/auth/user').set(auth).expect(200);
    expect(me.body.email).toBe('u@x.ec');

    const short = await ctx
      .http()
      .put('/clients/auth/user')
      .set(auth)
      .send({ password: '123' });
    expect(short.status).toBe(422);
    expect(short.body.message).toBe(
      'Password should be at least 6 characters.',
    );

    const same = await ctx
      .http()
      .put('/clients/auth/user')
      .set(auth)
      .send({ password: 'secreto123' });
    expect(same.status).toBe(422);
    expect(same.body.message).toBe(
      'New password should be different from the old password.',
    );

    await ctx
      .http()
      .put('/clients/auth/user')
      .set(auth)
      .send({ password: 'nueva-clave' })
      .expect(200);
    await signIn('u@x.ec', 'nueva-clave').expect(200);

    await ctx.http().get('/clients/auth/user').expect(401);
  });

  it('resetPasswordForEmail: envía el enlace, no revela cuentas, y el enlace inicia sesión una sola vez', async () => {
    const id = await insertAuthUser(ctx.db, { email: 'olvido@x.ec' });

    await ctx
      .http()
      .post('/clients/auth/recover')
      .send({ email: 'nadie@x.ec' })
      .expect(200);
    expect(ctx.mail.sent).toHaveLength(0);

    await ctx
      .http()
      .post('/clients/auth/recover')
      .send({ email: 'Olvido@x.ec' })
      .expect(200);
    expect(ctx.mail.sent).toHaveLength(1);
    expect(ctx.mail.sent[0]).toMatchObject({
      to: 'olvido@x.ec',
      subject: 'Reset Your Password',
    });
    const link =
      /https:\/\/app\.connexo\.test\/#recovery_token=([^&"]+)&amp;type=recovery/.exec(
        ctx.mail.sent[0].html,
      );
    expect(link).not.toBeNull();
    const token = decodeURIComponent(link![1]);

    const session = await ctx
      .http()
      .post('/clients/auth/verify')
      .send({ token, type: 'recovery' })
      .expect(200);
    expect(session.body.user.id).toBe(id);

    const again = await ctx
      .http()
      .post('/clients/auth/verify')
      .send({ token, type: 'recovery' });
    expect(again.status).toBe(401);
    expect(again.body.message).toBe('Email link is invalid or has expired');
  });
});
