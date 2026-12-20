import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../core/config/env.schema.js';
import { WebPushSender } from '../../../core/push/web-push.sender.js';

export {
  PushDeliveryError,
  type PushSender,
  type PushTarget,
} from '../../../core/push/web-push.sender.js';

export const PUSH_SENDER = Symbol('PUSH_SENDER');

/** Web Push con las llaves VAPID de sellers (antes, secretos de su Edge Function sendPush). */
export const sellersPushSenderProvider = {
  provide: PUSH_SENDER,
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>) =>
    new WebPushSender({
      subject: config.get('SELLERS_VAPID_SUBJECT', { infer: true }),
      publicKey: config.get('SELLERS_VAPID_PUBLIC_KEY', { infer: true }),
      privateKey: config.get('SELLERS_VAPID_PRIVATE_KEY', { infer: true }),
    }),
};
