export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: Date;
}

export interface PushSubscriptionInput {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string | null;
}

export interface PushSubscriptionsRepository {
  /** Único por (user_id, endpoint): varias cuentas pueden compartir un teléfono. */
  upsert(input: PushSubscriptionInput): Promise<PushSubscriptionRecord>;
  listByUser(userId: string): Promise<PushSubscriptionRecord[]>;
  exists(userId: string, endpoint: string): Promise<boolean>;
  /** Sin userId borra el endpoint para todas las cuentas. */
  deleteByEndpoint(endpoint: string, userId?: string): Promise<void>;
}

export const PUSH_SUBSCRIPTIONS_REPOSITORY = Symbol(
  'PUSH_SUBSCRIPTIONS_REPOSITORY',
);
