import { Injectable } from '@nestjs/common';
import type { PushSubscription } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

export interface DeviceInput {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}

export interface DeviceAccount {
  user_id: string;
  name: string;
  is_me: boolean;
}

export interface PushSubscriptionsRepository {
  /** INSERT … ON CONFLICT (user_id, endpoint) DO UPDATE */
  upsert(input: DeviceInput): Promise<void>;
  listByUser(userId: string): Promise<PushSubscription[]>;
  exists(userId: string, endpoint: string): Promise<boolean>;
  deleteOwn(userId: string, endpoint: string): Promise<number>;
  /** Endpoints de la lista que también usa otra cuenta (dispositivo compartido). */
  sharedEndpoints(
    endpoints: string[],
    exceptUserId: string,
  ): Promise<Set<string>>;
  /** Cuentas registradas en un dispositivo, con el nombre del negocio. */
  accountsOnEndpoint(
    endpoint: string,
    viewerId: string,
  ): Promise<DeviceAccount[]>;
}

export const CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY = Symbol(
  'CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY',
);

@Injectable()
export class PrismaClientPushSubscriptionsRepository implements PushSubscriptionsRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  async upsert({ userId, endpoint, p256dh, auth, userAgent }: DeviceInput) {
    await this.db.pushSubscription.upsert({
      where: { user_id_endpoint: { user_id: userId, endpoint } },
      create: {
        user_id: userId,
        endpoint,
        p256dh,
        auth,
        user_agent: userAgent ?? null,
      },
      update: { p256dh, auth, user_agent: userAgent ?? null },
    });
  }

  listByUser(userId: string) {
    return this.db.pushSubscription.findMany({ where: { user_id: userId } });
  }

  async exists(userId: string, endpoint: string) {
    return (
      (await this.db.pushSubscription.count({
        where: { user_id: userId, endpoint },
      })) > 0
    );
  }

  async deleteOwn(userId: string, endpoint: string) {
    return (
      await this.db.pushSubscription.deleteMany({
        where: { user_id: userId, endpoint },
      })
    ).count;
  }

  async sharedEndpoints(endpoints: string[], exceptUserId: string) {
    const rows = await this.db.pushSubscription.findMany({
      where: { endpoint: { in: endpoints }, user_id: { not: exceptUserId } },
      select: { endpoint: true },
    });
    return new Set(rows.map((r) => r.endpoint));
  }

  async accountsOnEndpoint(endpoint: string, viewerId: string) {
    const rows = await this.db.pushSubscription.findMany({
      where: { endpoint },
      select: {
        user_id: true,
        users: {
          select: {
            profiles: { select: { displayName: true, username: true } },
          },
        },
      },
    });
    return rows
      .map((r) => {
        const profile = r.users.profiles;
        const name =
          profile?.displayName?.trim() || profile?.username || 'Negocio';
        return { user_id: r.user_id, name, is_me: r.user_id === viewerId };
      })
      .sort(
        (a, b) =>
          Number(b.is_me) - Number(a.is_me) || a.name.localeCompare(b.name),
      );
  }
}
