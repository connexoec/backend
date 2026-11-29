import { Injectable } from '@nestjs/common';
import type {
  Notification,
  Prisma,
} from '../../../generated/prisma-sellers/client.js';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import type {
  NotificationPayload,
  NotificationRecord,
} from './notification.types.js';
import {
  NOTIFICATIONS_PER_USER,
  type NotificationsRepository,
} from './notifications.repository.js';

const toRecord = (row: Notification): NotificationRecord => ({
  ...row,
  data: (row.data ?? {}) as Record<string, unknown>,
});

@Injectable()
export class PrismaNotificationsRepository implements NotificationsRepository {
  constructor(private readonly db: SellersPrismaService) {}

  async create(userId: string, payload: NotificationPayload) {
    const row = await this.db.$transaction(async (tx) => {
      const created = await tx.notification.create({
        data: {
          user_id: userId,
          type: payload.type,
          title: payload.title,
          body: payload.body ?? null,
          url: payload.url ?? null,
          data: (payload.data ?? {}) as Prisma.InputJsonValue,
        },
      });
      const keep = await tx.notification.findMany({
        select: { id: true },
        where: { user_id: userId },
        orderBy: { created_at: 'desc' },
        take: NOTIFICATIONS_PER_USER,
      });
      await tx.notification.deleteMany({
        where: { user_id: userId, id: { notIn: keep.map((n) => n.id) } },
      });
      return created;
    });
    return toRecord(row);
  }

  async listByUser(userId: string, limit: number) {
    const rows = await this.db.notification.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: limit,
    });
    return rows.map(toRecord);
  }

  async existsWithDedupeKey(userId: string, dedupeKey: string) {
    const found = await this.db.notification.findFirst({
      select: { id: true },
      where: {
        user_id: userId,
        data: { path: ['dedupeKey'], equals: dedupeKey },
      },
    });
    return !!found;
  }

  async markAllRead(userId: string) {
    await this.db.notification.updateMany({
      where: { user_id: userId, read: false },
      data: { read: true },
    });
  }
}
