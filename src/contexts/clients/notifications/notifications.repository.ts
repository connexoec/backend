import { Injectable } from '@nestjs/common';
import type {
  Notification,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

export type NotificationRow = Notification;

export interface NewNotification {
  userId: string;
  type: string;
  title: string;
  body: string | null;
  url: string | null;
  data?: Record<string, unknown> | null;
}

export interface NotificationsRepository {
  create(input: NewNotification): Promise<NotificationRow>;
  listByUser(userId: string, limit: number): Promise<NotificationRow[]>;
  markAllRead(userId: string): Promise<void>;
  /** claim_notification_push: marca pushed_at si estaba vacío. true = gana el envío. */
  claimPush(id: string): Promise<boolean>;
}

export const CLIENT_NOTIFICATIONS_REPOSITORY = Symbol(
  'CLIENT_NOTIFICATIONS_REPOSITORY',
);

@Injectable()
export class PrismaClientNotificationsRepository implements NotificationsRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  create(input: NewNotification) {
    return this.db.notification.create({
      data: {
        user_id: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        url: input.url,
        data: (input.data ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  listByUser(userId: string, limit: number) {
    return this.db.notification.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: limit,
    });
  }

  async markAllRead(userId: string) {
    await this.db.notification.updateMany({
      where: { user_id: userId, read: false },
      data: { read: true },
    });
  }

  async claimPush(id: string) {
    const { count } = await this.db.notification.updateMany({
      where: { id, pushed_at: null },
      data: { pushed_at: new Date() },
    });
    return count > 0;
  }
}
