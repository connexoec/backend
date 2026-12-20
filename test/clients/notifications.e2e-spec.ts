import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import {
  accessToken,
  type ClientsTestContext,
  createClientsApp,
  eventually,
  insertAuthUser,
  makePlatformAdmin,
  resetClientsDb,
} from '../support/clients.js';

/** Avisos, push (sendPush), dispositivos, tiempo real, chats y monitoreo. */
describe('Clients · avisos, push, tiempo real, chat y monitoreo (e2e)', () => {
  let ctx: ClientsTestContext;
  let ownerId: string;
  let owner: string;
  let otherId: string;
  let other: string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await createClientsApp();
    await ctx.app.listen(0);
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    ctx.push.sent.length = 0;
    ctx.mail.sent.length = 0;
    ownerId = await insertAuthUser(ctx.db, {
      email: 'dueno@x.ec',
      username: 'pizzeria',
    });
    owner = await accessToken(ctx, 'dueno@x.ec');
    otherId = await insertAuthUser(ctx.db, {
      email: 'otro@x.ec',
      username: 'barberia',
    });
    other = await accessToken(ctx, 'otro@x.ec');
  });

  const connect = (token: string): Promise<Socket> => {
    const { port } = ctx.app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://127.0.0.1:${port}/clients`, {
      auth: { token },
      transports: ['websocket'],
    });
    return eventually(() => {
      expect(socket.connected).toBe(true);
      return socket;
    });
  };
  const subscribe = (socket: Socket, table: string, filter?: string) =>
    socket.emitWithAck('subscribe', { table, filter }) as Promise<{
      ok: boolean;
      id?: string;
      error?: string;
    }>;

  it('lista y marca leídos; la push sale una sola vez y con el nombre en dispositivos compartidos', async () => {
    await ctx.db.profile.update({
      where: { id: ownerId },
      data: { displayName: 'Pizzería Don Luigi' },
    });
    const device = {
      endpoint: 'https://push.test/compartido',
      p256dh: 'k',
      auth: 'a',
    };
    await ctx
      .http()
      .put('/clients/push/subscriptions')
      .set(as(owner))
      .send(device)
      .expect(204);
    await ctx
      .http()
      .put('/clients/push/subscriptions')
      .set(as(other))
      .send(device)
      .expect(204);

    await ctx
      .http()
      .post('/clients/leads/submit')
      .send({ ownerId, name: 'Ana', email: 'a@b.co' })
      .expect(200);
    await eventually(() => expect(ctx.push.sent).toHaveLength(1));
    const notice = await ctx.db.notification.findFirstOrThrow({
      where: { user_id: ownerId },
    });
    expect(ctx.push.sent[0].payload).toEqual({
      title: 'Pizzería Don Luigi · Nuevo contacto 🤝',
      body: 'Alguien dejó sus datos en tu perfil.',
      url: '?tab=contacts',
      tag: notice.id,
    });
    expect(notice.pushed_at).not.toBeNull();

    const list = await ctx
      .http()
      .get('/clients/notifications')
      .set(as(owner))
      .expect(200);
    expect(list.body).toHaveLength(1);
    await ctx
      .http()
      .post('/clients/notifications/read')
      .set(as(owner))
      .expect(204);
    expect(await ctx.db.notification.count({ where: { read: false } })).toBe(0);
  });

  it('dispositivos: cuentas en un mismo teléfono y liberar otra cuenta', async () => {
    const endpoint = 'https://push.test/tel';
    await ctx
      .http()
      .put('/clients/push/subscriptions')
      .set(as(owner))
      .send({ endpoint, p256dh: 'k', auth: 'a' })
      .expect(204);
    await ctx
      .http()
      .put('/clients/push/subscriptions')
      .set(as(other))
      .send({ endpoint, p256dh: 'k', auth: 'a' })
      .expect(204);

    const accounts = await ctx
      .http()
      .get('/clients/push/devices/accounts')
      .query({ endpoint })
      .set(as(owner))
      .expect(200);
    expect(accounts.body).toEqual([
      { user_id: ownerId, name: 'pizzeria', is_me: true },
      { user_id: otherId, name: 'barberia', is_me: false },
    ]);

    const released = await ctx
      .http()
      .delete(`/clients/push/devices/accounts/${otherId}`)
      .query({ endpoint })
      .set(as(owner))
      .expect(200);
    expect(released.body).toEqual({ released: true });
    expect(await ctx.db.pushSubscription.count()).toBe(1);

    const stranger = await ctx
      .http()
      .get('/clients/push/devices/accounts')
      .query({ endpoint: 'https://otro' })
      .set(as(owner));
    expect(stranger.body).toEqual([]);

    await ctx
      .http()
      .delete('/clients/push/subscriptions')
      .query({ endpoint })
      .set(as(owner))
      .expect(204);
    expect(await ctx.db.pushSubscription.count()).toBe(0);
  });

  it('tiempo real: solo se escuchan filas propias y llega el payload de Supabase', async () => {
    const socket = await connect(owner);
    try {
      expect(
        (await subscribe(socket, 'links', `userId=eq.${otherId}`)).ok,
      ).toBe(false);
      expect((await subscribe(socket, 'profiles')).ok).toBe(false);
      const sub = await subscribe(socket, 'links', `userId=eq.${ownerId}`);
      expect(sub.ok).toBe(true);

      const events: Record<string, unknown>[] = [];
      socket.on('postgres_changes', (p) => events.push(p));

      const link = await ctx
        .http()
        .post('/clients/links')
        .set(as(owner))
        .send({ title: 'X', url: 'https://x' })
        .expect(201);
      await ctx
        .http()
        .post('/clients/links')
        .set(as(other))
        .send({ title: 'Ajeno', url: 'https://y' })
        .expect(201);
      await ctx
        .http()
        .delete(`/clients/links/${link.body.id}`)
        .set(as(owner))
        .expect(204);

      await eventually(() => expect(events).toHaveLength(2));
      expect(events[0]).toMatchObject({
        subscription: sub.id,
        schema: 'public',
        table: 'links',
        eventType: 'INSERT',
        new: { id: link.body.id, title: 'X' },
      });
      expect(events[1]).toMatchObject({
        eventType: 'DELETE',
        old: { id: link.body.id },
        new: {},
      });
    } finally {
      socket.disconnect();
    }
  });

  it('chat: participantes, mensajes y aviso a los demás', async () => {
    const chat = await ctx.db.chat.create({
      data: { participants: [ownerId, otherId] },
    });
    await ctx
      .http()
      .post(`/clients/chats/${chat.id}/messages`)
      .set(as(owner))
      .send({ text: 'Hola, ¿tienen turno?' })
      .expect(201);

    expect(
      (await ctx.http().get('/clients/chats').set(as(other))).body,
    ).toHaveLength(1);
    const msgs = await ctx
      .http()
      .get(`/clients/chats/${chat.id}/messages`)
      .set(as(other))
      .expect(200);
    expect(msgs.body).toEqual([
      expect.objectContaining({
        senderId: ownerId,
        text: 'Hola, ¿tienen turno?',
      }),
    ]);

    expect(
      await ctx.db.notification.findFirstOrThrow({
        where: { user_id: otherId },
      }),
    ).toMatchObject({
      type: 'message',
      title: 'Nuevo mensaje 💬',
      body: 'Hola, ¿tienen turno?',
      url: '?tab=chat',
      data: { chatId: chat.id },
    });
    expect(
      await ctx.db.notification.count({ where: { user_id: ownerId } }),
    ).toBe(0);

    const strangerId = await insertAuthUser(ctx.db, { email: 'extra@x.ec' });
    expect(strangerId).toBeTruthy();
    const stranger = await accessToken(ctx, 'extra@x.ec');
    expect(
      (
        await ctx
          .http()
          .get(`/clients/chats/${chat.id}/messages`)
          .set(as(stranger))
      ).body,
    ).toEqual([]);
  });

  it('log_client_error: deduplica 2 min, solo avisa error/critical y describe al afectado', async () => {
    const report = (body: object, token?: string) => {
      const req = ctx.http().post('/clients/errors');
      return (token ? req.set(as(token)) : req).send(body).expect(200);
    };
    expect((await report({ message: '   ' })).body).toEqual({ id: null });

    const first = await report({
      message: 'TypeError: x',
      url: '/pizzeria',
      severity: 'critical',
      errorType: 'otro',
    });
    const again = await report({ message: 'TypeError: x', url: '/pizzeria' });
    expect(again.body.id).toBe(first.body.id);
    const row = await ctx.db.clientError.findUniqueOrThrow({
      where: { id: first.body.id },
    });
    expect(row).toMatchObject({
      error_type: 'render',
      severity: 'critical',
      user_id: null,
    });
    expect(row.notified_at).not.toBeNull();

    await eventually(() =>
      expect(
        ctx.mail.sent.filter((m) => m.to.includes('alertas@connexo.test')),
      ).toHaveLength(1),
    );
    const mail = ctx.mail.sent.find((m) =>
      m.to.includes('alertas@connexo.test'),
    )!;
    expect(mail.subject).toBe(
      '🔴 [Connexo] Error de un VISITANTE en la app/plantilla de un cliente',
    );
    expect(mail.from).toBe('Connexo Alertas <onboarding@resend.dev>');

    const warning = await report(
      { message: 'aviso', severity: 'warning' },
      owner,
    );
    expect(
      (
        await ctx.db.clientError.findUniqueOrThrow({
          where: { id: warning.body.id },
        })
      ).notified_at,
    ).toBeNull();
  });

  it('eventos del panel: se avisan al canal propio de admin', async () => {
    const adminId = await insertAuthUser(ctx.db, { email: 'super@connexo.ec' });
    await makePlatformAdmin(ctx.db, adminId);
    const admin = await accessToken(ctx, 'super@connexo.ec');

    const res = await ctx
      .http()
      .post('/clients/admin/events')
      .set(as(admin))
      .send({ eventType: 'profile_activated', targetEmail: 'dueno@x.ec' })
      .expect(201);

    await eventually(() =>
      expect(
        ctx.mail.sent.filter((m) => m.to.includes('panel@connexo.test')),
      ).toHaveLength(1),
    );
    const mail = ctx.mail.sent.find((m) =>
      m.to.includes('panel@connexo.test'),
    )!;
    expect(mail.subject).toBe('✅ [Connexo] Perfil activado — dueno@x.ec');
    expect(
      (
        await ctx.db.adminEvent.findUniqueOrThrow({
          where: { id: res.body.id },
        })
      ).notified_at,
    ).not.toBeNull();
  });
});
