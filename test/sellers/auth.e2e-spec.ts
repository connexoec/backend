import {
  createSellersApp,
  insertProfile,
  masterToken,
  resetSellersDb,
  type SellersTestContext,
} from '../support/sellers.js';

describe('Sellers · login (e2e)', () => {
  let ctx: SellersTestContext;

  beforeAll(async () => {
    ctx = await createSellersApp();
  });
  afterAll(() => ctx.app.close());
  beforeEach(() => resetSellersDb(ctx.db));

  it('entra con una clave hasheada por pgcrypto (migración) y no expone el hash', async () => {
    await insertProfile(ctx.db, {
      email: 'ana@connexo.ec',
      password: 'secreta',
      role: 'DISTRIBUTOR',
    });

    const res = await ctx
      .http()
      .post('/sellers/auth/login')
      .send({
        email: ' ANA@connexo.ec ',
        password: ' secreta ',
        selectedRole: 'DISTRIBUIDOR',
      })
      .expect(200);

    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({
      email: 'ana@connexo.ec',
      role: 'DISTRIBUTOR',
    });
    expect(res.body.user).not.toHaveProperty('password_hash');
    expect(res.body.user).not.toHaveProperty('password');
  });

  it('mensajes de error originales', async () => {
    await insertProfile(ctx.db, { email: 'v@connexo.ec', password: 'x' });

    const missing = await ctx
      .http()
      .post('/sellers/auth/login')
      .send({ email: 'no@x.ec', password: 'x' });
    expect(missing.status).toBe(404);
    expect(missing.body.message).toBe(
      'No existe ninguna cuenta con ese correo. Revísalo o pide al administrador que la cree.',
    );

    const bad = await ctx
      .http()
      .post('/sellers/auth/login')
      .send({ email: 'v@connexo.ec', password: 'y' });
    expect(bad.status).toBe(401);
    expect(bad.body.message).toBe(
      'La contraseña no coincide. Si la cuenta es nueva, la clave temporal es: connexo123',
    );

    const role = await ctx.http().post('/sellers/auth/login').send({
      email: 'v@connexo.ec',
      password: 'x',
      selectedRole: 'DISTRIBUIDOR',
    });
    expect(role.status).toBe(403);
    expect(role.body.message).toBe(
      'Acceso denegado. Tu cuenta está registrada como Vendedor.',
    );
  });

  it('el admin maestro se crea en el primer login con sede GLOBAL', async () => {
    const res = await ctx
      .http()
      .post('/sellers/auth/login')
      .send({ email: 'Master@Connexo.ec', password: 'clave-maestra' })
      .expect(200);
    expect(res.body.user).toMatchObject({
      role: 'SUPER_ADMIN',
      sede_asignada: 'GLOBAL',
      permiso_eliminar_sede: true,
    });
    expect(await ctx.db.profile.count({ where: { role: 'SUPER_ADMIN' } })).toBe(
      1,
    );
  });

  it('las rutas de sellers exigen el token', async () => {
    await ctx.http().get('/sellers/profiles').expect(401);
    await ctx
      .http()
      .get('/sellers/profiles')
      .set('Authorization', 'Bearer basura')
      .expect(401);
    const token = await masterToken(ctx);
    await ctx
      .http()
      .get('/sellers/profiles')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
