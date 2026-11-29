import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import type { Env } from '../../../core/config/env.schema.js';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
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

export const PUSH_SENDER = Symbol('PUSH_SENDER');

/** Web Push con llaves VAPID (antes, dentro de la Edge Function sendPush). */
@Injectable()
export class WebPushSender implements PushSender {
  readonly isConfigured: boolean;
  private readonly vapid?: {
    subject: string;
    publicKey: string;
    privateKey: string;
  };

  constructor(config: ConfigService<Env, true>) {
    const publicKey = config.get('SELLERS_VAPID_PUBLIC_KEY', { infer: true });
    const privateKey = config.get('SELLERS_VAPID_PRIVATE_KEY', { infer: true });
    this.isConfigured = !!publicKey && !!privateKey;
    if (publicKey && privateKey) {
      this.vapid = {
        subject: config.get('SELLERS_VAPID_SUBJECT', { infer: true }),
        publicKey,
        privateKey,
      };
    }
  }

  async send(target: PushTarget, payload: string): Promise<void> {
    if (!this.vapid) throw new PushDeliveryError(null, 'VAPID no configurado');
    try {
      await webpush.sendNotification(
        {
          endpoint: target.endpoint,
          keys: { p256dh: target.p256dh, auth: target.auth },
        },
        payload,
        { vapidDetails: this.vapid },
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
