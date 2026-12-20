import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

/** Paridad con supabase.storage.from('assets').upload / getPublicUrl / remove. */
describe('Clients · storage (e2e)', () => {
  let ctx: ClientsTestContext;
  let token: string;
  let userId: string;
  const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

  beforeAll(async () => {
    ctx = await createClientsApp();
    await resetClientsDb(ctx.db);
    userId = await insertAuthUser(ctx.db, { email: 'dueno@x.ec' });
    token = await accessToken(ctx, 'dueno@x.ec');
  });
  afterAll(() => ctx.app.close());

  const upload = (path: string, body: Buffer, upsert?: boolean) =>
    ctx
      .http()
      .put(`/clients/storage/assets/${path}`)
      .query(upsert === undefined ? {} : { upsert })
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'image/jpeg')
      .send(body);

  it('sube un archivo y se lee en la misma ruta pública que Supabase', async () => {
    const path = `products/${userId}/slot-1`;
    const res = await upload(path, image, true).expect(200);
    expect(res.body).toEqual({ path, fullPath: `assets/${path}` });

    const pub = await ctx
      .http()
      .get(`/storage/v1/object/public/assets/${path}`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pub.headers['content-type']).toBe('image/jpeg');
    expect(pub.headers['cache-control']).toBe('max-age=3600');
    expect(pub.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.compare(pub.body as Buffer, image)).toBe(0);
  });

  it('sin upsert no sobrescribe; con upsert reemplaza', async () => {
    const path = `gallery_images/${userId}/foto.jpg`;
    await upload(path, image).expect(200);
    const dup = await upload(path, Buffer.from('otra'));
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe('The resource already exists');

    await upload(path, Buffer.from('nueva'), true).expect(200);
    const pub = await ctx
      .http()
      .get(`/storage/v1/object/public/assets/${path}`)
      .expect(200);
    expect(pub.body.toString()).toBe('nueva');
  });

  it('remove borra y devuelve solo lo que existía', async () => {
    const path = `links/${userId}/icono.png`;
    await upload(path, image, true).expect(200);
    const res = await ctx
      .http()
      .delete('/clients/storage/assets')
      .set('Authorization', `Bearer ${token}`)
      .send({ prefixes: [path, `links/${userId}/no-existe.png`] })
      .expect(200);
    expect(res.body).toEqual([{ name: path, bucket_id: 'assets' }]);
    const gone = await ctx
      .http()
      .get(`/storage/v1/object/public/assets/${path}`);
    expect(gone.status).toBe(404);
    expect(gone.body.message).toBe('Object not found');
  });

  it('subir y borrar exigen sesión; leer es público', async () => {
    await ctx
      .http()
      .put(`/clients/storage/assets/x/${userId}/a.jpg`)
      .set('Content-Type', 'image/jpeg')
      .send(image)
      .expect(401);
    await ctx
      .http()
      .delete('/clients/storage/assets')
      .send({ prefixes: ['x'] })
      .expect(401);
  });

  it('bucket desconocido y rutas inválidas', async () => {
    const bucket = await ctx
      .http()
      .put(`/clients/storage/otro/a.jpg`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'image/jpeg')
      .send(image);
    expect(bucket.status).toBe(404);
    expect(bucket.body.message).toBe('Bucket not found');

    const traversal = await ctx
      .http()
      .get('/storage/v1/object/public/assets/a/%2E%2E/b');
    expect([400, 404]).toContain(traversal.status);
  });
});
