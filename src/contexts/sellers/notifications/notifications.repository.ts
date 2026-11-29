import type {
  NotificationPayload,
  NotificationRecord,
} from './notification.types.js';

export interface NotificationsRepository {
  /** Inserta y deja solo las 100 más recientes del usuario (ex trg_trim_notifications). */
  create(
    userId: string,
    payload: NotificationPayload,
  ): Promise<NotificationRecord>;
  listByUser(userId: string, limit: number): Promise<NotificationRecord[]>;
  existsWithDedupeKey(userId: string, dedupeKey: string): Promise<boolean>;
  markAllRead(userId: string): Promise<void>;
}

export const NOTIFICATIONS_REPOSITORY = Symbol('NOTIFICATIONS_REPOSITORY');

/** Máximo de avisos que se conservan por usuario. */
export const NOTIFICATIONS_PER_USER = 100;
