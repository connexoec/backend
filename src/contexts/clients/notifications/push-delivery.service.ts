import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  endpointHost,
  PushDeliveryError,
  type PushSender,
} from '../../../core/push/web-push.sender.js';
import {
  CLIENT_PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import {
  CLIENT_NOTIFICATIONS_REPOSITORY,
  type NotificationsRepository,
} from './notifications.repository.js';
import {
  CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY,
  type PushSubscriptionsRepository,
} from './push-subscriptions.repository.js';

export const CLIENTS_PUSH_SENDER = Symbol('CLIENTS_PUSH_SENDER');

export interface PushJob {
  id?: string;
  user_id: string;
  type?: string | null;
  title?: string | null;
  body?: string | null;
  url?: string | null;
}

export interface DeliveryResult {
  ok: boolean;
  sent: number;
  failed?: number;
  skipped?: string;
  reason?: string;
}

/** Recorte del nombre del negocio: Android corta el título. */
export function ownerLabel(raw: string): string {
  const name = raw.trim();
  if (!name) return '';
  return (name.length > 22 ? name.slice(0, 21).trimEnd() + '…' : name) + ' · ';
}

/** Port de la Edge Function sendPush de clients (versión desplegada). */
@Injectable()
export class ClientsPushDeliveryService {
  private readonly logger = new Logger(ClientsPushDeliveryService.name);

  constructor(
    @Inject(CLIENT_NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepository,
    @Inject(CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY)
    private readonly subscriptions: PushSubscriptionsRepository,
    @Inject(CLIENT_PROFILES_REPOSITORY)
    private readonly profiles: ProfilesRepository,
    @Inject(CLIENTS_PUSH_SENDER) private readonly sender: PushSender,
  ) {}

  async deliver(job: PushJob): Promise<DeliveryResult> {
    if (!this.sender.isConfigured) {
      this.logger.error(
        'Faltan CLIENTS_VAPID_PUBLIC_KEY / CLIENTS_VAPID_PRIVATE_KEY.',
      );
      return { ok: false, sent: 0, reason: 'vapid' };
    }
    if (!job.user_id) return { ok: false, sent: 0, reason: 'sin user_id' };

    // Una push por aviso: el primero que marca pushed_at gana.
    if (job.id && !(await this.notifications.claimPush(job.id))) {
      return { ok: true, sent: 0, skipped: 'ya enviada' };
    }

    const subs = await this.subscriptions.listByUser(job.user_id);
    if (subs.length === 0) return { ok: true, sent: 0 };

    // En un dispositivo que comparten varias cuentas se antepone el nombre del negocio.
    let shared = new Set<string>();
    let label = '';
    try {
      shared = await this.subscriptions.sharedEndpoints(
        subs.map((s) => s.endpoint),
        job.user_id,
      );
      if (shared.size > 0) {
        const profile = await this.profiles.findById(job.user_id);
        label = ownerLabel(profile?.displayName || profile?.username || '');
      }
    } catch {
      // Perder el nombre es menos grave que perder el aviso.
    }

    const title = job.title ?? 'Connexo';
    const payloadFor = (t: string) =>
      JSON.stringify({
        title: t,
        body: job.body ?? '',
        url: job.url ?? '/',
        // Un tag por aviso: dos pedidos seguidos no se reemplazan en el teléfono.
        tag: job.id ?? job.type ?? 'connexo',
      });
    const plain = payloadFor(title);
    const labeled = label ? payloadFor(label + title) : plain;

    let sent = 0;
    let failed = 0;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await this.sender.send(
            sub,
            shared.has(sub.endpoint) ? labeled : plain,
          );
          sent++;
        } catch (error) {
          failed++;
          const { statusCode, detail } =
            error instanceof PushDeliveryError
              ? error
              : new PushDeliveryError(null, String(error));
          this.logger.error(
            `fallo user=${job.user_id} host=${endpointHost(sub.endpoint)} status=${statusCode}: ${detail}`,
          );
          // 404/410 = suscripción caducada. El 403 no se borra (suele ser VAPID).
          if (statusCode === 404 || statusCode === 410) {
            await this.subscriptions.deleteOwn(job.user_id, sub.endpoint);
          }
        }
      }),
    );
    return { ok: true, sent, failed };
  }
}
