import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import {
  createSellersApp,
  eventually,
  insertProfile,
  loginToken,
  masterToken,
  resetSellersDb,
  type SellersTestContext,
} from '../support/sellers.js';

describe('Sellers · avisos, tiempo real y push (e2e)', () => {
  let ctx: SellersTestContext;
  let token: string;
  let userId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ctx = await createSellersApp();
    await ctx.app.listen(0);
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetSellersDb(ctx.db);
    ctx.push.sent.length = 0;
    token = await masterToken(ctx);
    userId = await insertProfile(ctx.db, { email: 'u@connexo.ec' });
  });

  const notify = (body: object) =>
    ctx
      .http()
      .post('/sellers/notifications')
      .set(auth())
      .send({ userId, type: 't', title: 'Hola', ...body });

  it('notify con dedupeKey no repite el aviso; list y markRead', async () => {
    const first = await notify({ body: 'b', dedupeKey: 'k1' }).expect(201);
    expect(first.body.notification).toMatchObject({
      user_id: userId,
      data: { dedupeKey: 'k1' },
      read: false,
    });
    const second = await notify({ dedupeKey: 'k1' }).expect(201);
    expect(second.body).toEqual({ notification: null });

    const list = await ctx
      .http()
      .get('/sellers/notifications')
      .query({ userId })
      .set(auth());
    expect(list.body).toHaveLength(1);

    await ctx
      .http()
      .post('/sellers/notifications/read')
      .set(auth())
      .send({ userId })
      .expect(204);
    expect(await ctx.db.notification.count({ where: { read: false } })).toBe(0);
  });

  it('conserva solo los 100 avisos más recientes por usuario', async () => {
    await ctx.db.notification.createMany({
      data: Array.from({ length: 100 }, (_, i) => ({
        user_id: userId,
        type: 't',
        title: `viejo ${i}`,
        created_at: new Date(Date.now() - 60_000 + i),
      })),
    });
    await notify({ title: 'nuevo' }).expect(201);
    expect(
      await ctx.db.notification.count({ where: { user_id: userId } }),
    ).toBe(100);
    expect(
      await ctx.db.notification.count({ where: { title: 'viejo 0' } }),
    ).toBe(0);
  });

  it('notifySuperAdmins excluye al indicado', async () => {
    const admin2 = await insertProfile(ctx.db, {
      email: 'a2@connexo.ec',
      role: 'SUPER_ADMIN',
    });
    const res = await ctx
      .http()
      .post('/sellers/notifications/super-admins')
      .set(auth())
      .send({ type: 't', title: 'x', exceptUserId: admin2 })
      .expect(201);
    expect(res.body).toEqual({ count: 1 });
  });

  it('cada aviso llega por Socket.IO al dueño y se envía como push a sus dispositivos', async () => {
    await ctx
      .http()
      .put('/sellers/push-subscriptions')
      .set(auth())
      .send({
        user_id: userId,
        endpoint: 'https://push.example/1',
        p256dh: 'k',
        auth: 'a',
      })
      .expect(200);

    const { port } = ctx.app.getHttpServer().address() as AddressInfo;
    const userToken = await loginToken(ctx, 'u@connexo.ec');
    const received: unknown[] = [];
    const socket: Socket = io(`http://127.0.0.1:${port}/sellers`, {
      auth: { token: userToken },
      transports: ['websocket'],
    });
    socket.on('notification', (n) => received.push(n));
    await eventually(() => expect(socket.connected).toBe(true));

    try {
      await notify({
        title: 'En vivo',
        body: 'cuerpo',
        url: '/x',
        type: 'sale',
      }).expect(201);

      await eventually(() => expect(received).toHaveLength(1));
      expect(received[0]).toMatchObject({ user_id: userId, title: 'En vivo' });

      await eventually(() => expect(ctx.push.sent).toHaveLength(1));
      expect(ctx.push.sent[0]).toEqual({
        target: expect.objectContaining({ endpoint: 'https://push.example/1' }),
        payload: { title: 'En vivo', body: 'cuerpo', url: '/x', tag: 'sale' },
      });
    } finally {
      socket.disconnect();
    }
  });

  it('el socket sin token válido se desconecta', async () => {
    const { port } = ctx.app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://127.0.0.1:${port}/sellers`, {
      auth: { token: 'malo' },
      transports: ['websocket'],
    });
    try {
      await eventually(() => expect(socket.connected).toBe(false), 2000);
    } finally {
      socket.disconnect();
    }
  });

  it('suscripciones push: exists y borrado por endpoint', async () => {
    const sub = {
      user_id: userId,
      endpoint: 'https://push.example/2',
      p256dh: 'k',
      auth: 'a',
    };
    await ctx
      .http()
      .put('/sellers/push-subscriptions')
      .set(auth())
      .send(sub)
      .expect(200);
    await ctx
      .http()
      .put('/sellers/push-subscriptions')
      .set(auth())
      .send({ ...sub, p256dh: 'k2' })
      .expect(200);
    expect(await ctx.db.pushSubscription.count()).toBe(1);

    const exists = await ctx
      .http()
      .get('/sellers/push-subscriptions/exists')
      .query({ userId, endpoint: sub.endpoint })
      .set(auth());
    expect(exists.body).toEqual({ exists: true });

    await ctx
      .http()
      .delete('/sellers/push-subscriptions')
      .query({ endpoint: sub.endpoint })
      .set(auth())
      .expect(204);
    expect(await ctx.db.pushSubscription.count()).toBe(0);
  });
});
