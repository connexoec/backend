import * as webpush from 'web-push';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidKeys {
  subject: string;
  publicKey?: string;
  privateKey?: string;
}

/** Falla de entrega con el código HTTP del servicio de push (404/410 = caducada). */
export class PushDeliveryError extends Error {
  constructor(
    readonly statusCode: number | null,
    readonly detail: string,
  ) {
    super(detail);
  }
}

export interface PushSender {
  readonly isConfigured: boolean;
  send(target: PushTarget, payload: string): Promise<void>;
}

/**
 * Web Push con llaves VAPID. Cada contexto (sellers, clients) tiene sus propias
 * llaves, igual que sus Edge Functions sendPush.
 */
export class WebPushSender implements PushSender {
  readonly isConfigured: boolean;

  constructor(private readonly vapid: VapidKeys) {
    this.isConfigured = !!vapid.publicKey && !!vapid.privateKey;
  }

  async send(target: PushTarget, payload: string): Promise<void> {
    if (!this.vapid.publicKey || !this.vapid.privateKey) {
      throw new PushDeliveryError(null, 'VAPID no configurado');
    }
    try {
      await webpush.sendNotification(
        {
          endpoint: target.endpoint,
          keys: { p256dh: target.p256dh, auth: target.auth },
        },
        payload,
        {
          vapidDetails: {
            subject: this.vapid.subject,
            publicKey: this.vapid.publicKey,
            privateKey: this.vapid.privateKey,
          },
        },
      );
    } catch (error) {
      const e = error as {
        statusCode?: number;
        body?: string;
        message?: string;
      };
      throw new PushDeliveryError(
        e?.statusCode ?? null,
        String(e?.body ?? e?.message ?? error).slice(0, 300),
      );
    }
  }
}

/** Host del endpoint, para los logs (sin exponer el token del dispositivo). */
export function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return '?';
  }
}
