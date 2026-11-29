import {
  createSellersApp,
  insertProfile,
  loginToken,
  masterToken,
  resetSellersDb,
  type SellersTestContext,
} from '../support/sellers.js';

describe('Sellers · perfiles y equipo (e2e)', () => {
  let ctx: SellersTestContext;
  let token: string;
  let distId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ctx = await createSellersApp();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetSellersDb(ctx.db);
    token = await masterToken(ctx);
    distId = await insertProfile(ctx.db, {
      email: 'dist@connexo.ec',
      role: 'DISTRIBUTOR',
      sede_asignada: 'sede-ve-1',
    });
  });

  it('addTeamMember + login con la clave temporal + getTeam sin columnas pesadas', async () => {
    const created = await ctx
      .http()
      .post(`/sellers/profiles/${distId}/team`)
      .set(auth())
      .send({ name: 'Nuevo', email: ' Nuevo@Connexo.ec ' })
      .expect(201);
    expect(created.body).toMatchObject({
      email: 'nuevo@connexo.ec',
      parent_id: distId,
      sede_asignada: 'sede-ve-1',
      is_certified: false,
      wallet_balance: 0,
    });
    expect(created.body).not.toHaveProperty('password_hash');

    await loginToken(ctx, 'nuevo@connexo.ec', 'connexo123');

    const team = await ctx
      .http()
      .get(`/sellers/profiles/${distId}/team`)
      .set(auth())
      .expect(200);
    expect(team.body).toHaveLength(1);
    expect(Object.keys(team.body[0]).sort()).toEqual(
      [
        'badges',
        'created_at',
        'email',
        'full_name',
        'id',
        'is_certified',
        'parent_id',
        'role',
        'sede_asignada',
        'tier',
        'tier_start_date',
        'wallet_balance',
      ].sort(),
    );

    const dup = await ctx
      .http()
      .post(`/sellers/profiles/${distId}/team`)
      .set(auth())
      .send({ email: 'nuevo@connexo.ec' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe(
      'Ya existe una cuenta con el correo nuevo@connexo.ec.',
    );
  });

  it('updateProfile: cambio de clave hasheado, correo duplicado y perfil inexistente', async () => {
    await ctx
      .http()
      .patch(`/sellers/profiles/${distId}`)
      .set(auth())
      .send({ password: 'nueva' })
      .expect(200);
    await loginToken(ctx, 'dist@connexo.ec', 'nueva');
    const stored = await ctx.db.profile.findUniqueOrThrow({
      where: { id: distId },
    });
    expect(stored.password_hash).toMatch(/^\$2[aby]\$/);

    const dup = await ctx
      .http()
      .patch(`/sellers/profiles/${distId}`)
      .set(auth())
      .send({ email: 'MASTER@connexo.ec' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe(
      'Ese correo ya está registrado por otro usuario.',
    );

    await ctx
      .http()
      .get('/sellers/profiles/00000000-0000-4000-8000-000000000000')
      .set(auth())
      .expect(404);
  });

  it('certify, badges y getAllProfiles', async () => {
    const seller = await insertProfile(ctx.db, {
      email: 's@connexo.ec',
      is_certified: false,
    });
    await ctx
      .http()
      .post(`/sellers/profiles/${seller}/certify`)
      .set(auth())
      .expect(201);
    expect(
      (await ctx.db.profile.findUniqueOrThrow({ where: { id: seller } }))
        .is_certified,
    ).toBe(true);

    await ctx
      .http()
      .put(`/sellers/profiles/${seller}/badges`)
      .set(auth())
      .send({ badges: ['a'] })
      .expect(200);
    const badges = await ctx
      .http()
      .get(`/sellers/profiles/${seller}/badges`)
      .set(auth())
      .expect(200);
    expect(badges.body).toEqual({ badges: ['a'] });

    const all = await ctx
      .http()
      .get('/sellers/profiles')
      .set(auth())
      .expect(200);
    expect(all.body).toHaveLength(3);
    expect(
      new Date(all.body[0].created_at) >= new Date(all.body[2].created_at),
    ).toBe(true);
  });

  it('deleteTeamMember borra al usuario, sus dependientes y sus ventas y pedidos', async () => {
    const child = await insertProfile(ctx.db, {
      email: 'c@connexo.ec',
      parent_id: distId,
    });
    const grandchild = await insertProfile(ctx.db, {
      email: 'g@connexo.ec',
      parent_id: child,
    });
    await ctx.db.sale.create({ data: { seller_id: child } });
    await ctx.db.inventoryRequest.create({ data: { distributor_id: distId } });

    await ctx
      .http()
      .delete(`/sellers/profiles/${distId}`)
      .set(auth())
      .expect(200);

    expect(
      await ctx.db.profile.count({ where: { id: { in: [distId, child] } } }),
    ).toBe(0);
    expect(await ctx.db.sale.count()).toBe(0);
    expect(await ctx.db.inventoryRequest.count()).toBe(0);
    // El nieto queda huérfano (FK ON DELETE SET NULL), como en Supabase.
    expect(
      (await ctx.db.profile.findUniqueOrThrow({ where: { id: grandchild } }))
        .parent_id,
    ).toBeNull();
  });
});
