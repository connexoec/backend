import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import { SellersEvents } from '../shared/sellers.events.js';
import type {
  NotificationCreatedEvent,
  NotificationPayload,
  NotificationRecord,
} from './notification.types.js';
import {
  NOTIFICATIONS_REPOSITORY,
  type NotificationsRepository,
} from './notifications.repository.js';

export interface NotifyInput extends NotificationPayload {
  dedupeKey?: string | null;
}

/**
 * Crear y leer avisos. Cada aviso creado emite `NotificationCreated`, que
 * dispara la push y el tiempo real (antes: webhook pg_net + Supabase Realtime).
 */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepository,
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    private readonly events: EventEmitter2,
  ) {}

  list(userId: string, limit = 40) {
    return this.notifications.listByUser(userId, limit);
  }

  markAllRead(userId: string) {
    return this.notifications.markAllRead(userId);
  }

  /** Port de la función SQL notify_user. */
  async notifyUser(
    userId: string | null | undefined,
    payload: NotificationPayload,
  ): Promise<NotificationRecord | null> {
    if (!userId) return null;
    const notification = await this.notifications.create(userId, payload);
    await this.events.emitAsync(SellersEvents.NotificationCreated, {
      notification,
    } satisfies NotificationCreatedEvent);
    return notification;
  }

  /** Port de la función SQL notify_super_admins (la usan los avisos automáticos). */
  async notifySuperAdminsRaw(
    payload: NotificationPayload,
    exceptUserId?: string | null,
  ) {
    for (const id of await this.superAdminsExcept(exceptUserId)) {
      await this.notifyUser(id, payload);
    }
  }

  /** dataService.notify: `dedupeKey` evita repetir el mismo aviso. */
  async notify(userId: string | null | undefined, input: NotifyInput) {
    if (!userId || !input.title) return null;
    const { dedupeKey, ...payload } = input;
    if (dedupeKey) {
      if (await this.notifications.existsWithDedupeKey(userId, dedupeKey))
        return null;
      payload.data = { ...payload.data, dedupeKey };
    }
    return this.notifyUser(userId, payload);
  }

  /** dataService.notifySuperAdmins: igual que notify, a todos los super admins. */
  async notifySuperAdmins(input: NotifyInput, exceptUserId?: string | null) {
    const targets = await this.superAdminsExcept(exceptUserId);
    await Promise.all(targets.map((id) => this.notify(id, input)));
    return targets.length;
  }

  private async superAdminsExcept(exceptUserId?: string | null) {
    return (await this.profiles.superAdminIds()).filter(
      (id) => id !== exceptUserId,
    );
  }
}
