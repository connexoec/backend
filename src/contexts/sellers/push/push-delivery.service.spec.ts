import {
  PushDeliveryError,
  type PushSender,
  type PushTarget,
} from './push-sender.js';
import { PushDeliveryService } from './push-delivery.service.js';
import type {
  PushSubscriptionInput,
  PushSubscriptionRecord,
  PushSubscriptionsRepository,
} from './push-subscriptions.repository.js';

class FakeSubscriptions implements PushSubscriptionsRepository {
  rows: PushSubscriptionRecord[] = [];
  async upsert(input: PushSubscriptionInput) {
    const row = {
      id: input.endpoint,
      created_at: new Date(),
      user_agent: null,
      ...input,
    };
    this.rows.push(row);
    return row;
  }
  async listByUser(userId: string) {
    return this.rows.filter((r) => r.user_id === userId);
  }
  async exists() {
    return false;
  }
  async deleteByEndpoint(endpoint: string, userId?: string) {
    this.rows = this.rows.filter(
      (r) => !(r.endpoint === endpoint && (!userId || r.user_id === userId)),
    );
  }
}

class FakeSender implements PushSender {
  isConfigured = true;
  sent: { target: PushTarget; payload: string }[] = [];
  failures = new Map<string, number>();
  async send(target: PushTarget, payload: string) {
    const status = this.failures.get(target.endpoint);
    if (status) throw new PushDeliveryError(status, 'falló');
    this.sent.push({ target, payload });
  }
}

/** Paridad con la Edge Function sendPush del proyecto sellers. */
describe('PushDeliveryService', () => {
  let subs: FakeSubscriptions;
  let sender: FakeSender;
  let service: PushDeliveryService;

  beforeEach(async () => {
    subs = new FakeSubscriptions();
    sender = new FakeSender();
    service = new PushDeliveryService(subs, sender);
    for (const endpoint of [
      'https://ok.push/1',
      'https://gone.push/2',
      'https://forbidden.push/3',
    ]) {
      await subs.upsert({ user_id: 'u1', endpoint, p256dh: 'k', auth: 'a' });
    }
  });

  it('envía el payload con valores por defecto a todos los dispositivos', async () => {
    sender.failures.clear();
    const result = await service.deliver({
      user_id: 'u1',
      title: null,
      body: null,
      url: null,
      type: null,
    });
    expect(result).toMatchObject({ ok: true, sent: 3, failed: 0 });
    expect(JSON.parse(sender.sent[0].payload)).toEqual({
      title: 'Connexo Ventas',
      body: '',
      url: '/',
      tag: 'connexo',
    });
  });

  it('borra suscripciones caducadas (410) pero no las rechazadas por llaves (403)', async () => {
    sender.failures.set('https://gone.push/2', 410);
    sender.failures.set('https://forbidden.push/3', 403);
    const result = await service.deliver({ user_id: 'u1', title: 'Hola' });
    expect(result).toMatchObject({ sent: 1, failed: 2 });
    expect(subs.rows.map((r) => r.endpoint)).toEqual([
      'https://ok.push/1',
      'https://forbidden.push/3',
    ]);
  });

  it('sin dispositivos no envía nada', async () => {
    expect(
      await service.deliver({ user_id: 'otro', title: 'x' }),
    ).toMatchObject({ ok: true, sent: 0 });
  });

  it('sin VAPID no intenta enviar', async () => {
    sender.isConfigured = false;
    expect(await service.deliver({ user_id: 'u1', title: 'x' })).toMatchObject({
      ok: false,
      reason: 'vapid',
    });
    expect(sender.sent).toHaveLength(0);
  });
});
