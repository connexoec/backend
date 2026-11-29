import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PUSH_SENDER,
  PushDeliveryError,
  type PushSender,
} from './push-sender.js';
import {
  PUSH_SUBSCRIPTIONS_REPOSITORY,
  type PushSubscriptionsRepository,
} from './push-subscriptions.repository.js';

export interface PushableNotification {
  user_id: string;
  type?: string | null;
  title?: string | null;
  body?: string | null;
  url?: string | null;
}

export interface DeliveryResult {
  ok: boolean;
  sent: number;
  failed: number;
  reason?: string;
  results: {
    host: string;
    ok: boolean;
    statusCode?: number | null;
    detail?: string;
  }[];
}

/** Port de la Edge Function sendPush del proyecto sellers. */
@Injectable()
export class PushDeliveryService {
  private readonly logger = new Logger(PushDeliveryService.name);

  constructor(
    @Inject(PUSH_SUBSCRIPTIONS_REPOSITORY)
    private readonly subscriptions: PushSubscriptionsRepository,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
  ) {}

  async deliver(notification: PushableNotification): Promise<DeliveryResult> {
    const empty = { sent: 0, failed: 0, results: [] };
    if (!this.sender.isConfigured) {
      this.logger.error(
        'Faltan SELLERS_VAPID_PUBLIC_KEY / SELLERS_VAPID_PRIVATE_KEY.',
      );
      return { ok: false, reason: 'vapid', ...empty };
    }
    if (!notification.user_id)
      return { ok: false, reason: 'sin user_id', ...empty };

    const subs = await this.subscriptions.listByUser(notification.user_id);
    if (subs.length === 0) return { ok: true, ...empty };

    const payload = JSON.stringify({
      title: notification.title ?? 'Connexo Ventas',
      body: notification.body ?? '',
      url: notification.url ?? '/',
      tag: notification.type ?? 'connexo',
    });

    const results: DeliveryResult['results'] = [];
    await Promise.all(
      subs.map(async (sub) => {
        const host = hostOf(sub.endpoint);
        try {
          await this.sender.send(sub, payload);
          results.push({ host, ok: true });
        } catch (error) {
          const { statusCode, detail } =
            error instanceof PushDeliveryError
              ? error
              : new PushDeliveryError(null, String(error));
          results.push({ host, ok: false, statusCode, detail });
          this.logger.error(
            `fallo user=${notification.user_id} host=${host} status=${statusCode}: ${detail}`,
          );
          // 404/410 = suscripción caducada → se elimina. El 403 no se borra:
          // suele ser configuración de llaves VAPID y se perdería un dispositivo válido.
          if (statusCode === 404 || statusCode === 410) {
            await this.subscriptions.deleteByEndpoint(
              sub.endpoint,
              notification.user_id,
            );
          }
        }
      }),
    );

    const sent = results.filter((r) => r.ok).length;
    return { ok: true, sent, failed: results.length - sent, results };
  }
}

function hostOf(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return '?';
  }
}
