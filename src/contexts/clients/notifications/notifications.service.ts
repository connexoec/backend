import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClientsEvents } from '../shared/clients.events.js';
import type { RowChangedEvent } from '../shared/row-changed.event.js';
import {
  CLIENT_NOTIFICATIONS_REPOSITORY,
  type NotificationRow,
  type NotificationsRepository,
} from './notifications.repository.js';
import { CLIENTS_PUSH_DISPATCHER, type PushDispatcher } from './push.queue.js';

export interface OwnerNotice {
  type: string;
  title: string;
  body?: string | null;
  url?: string | null;
  data?: Record<string, unknown> | null;
}

/** Avisos in-app de los dueños de negocio (tabla notifications). */
@Injectable()
export class ClientNotificationsService {
  constructor(
    @Inject(CLIENT_NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepository,
    @Inject(CLIENTS_PUSH_DISPATCHER) private readonly push: PushDispatcher,
    private readonly events: EventEmitter2,
  ) {}

  list(userId: string, limit = 40) {
    return this.notifications.listByUser(userId, limit);
  }

  markAllRead(userId: string) {
    return this.notifications.markAllRead(userId);
  }

  /**
   * Port de notify_owner. Guarda el aviso, lo publica en tiempo real y encola
   * la push (antes: trigger trg_notifications_push → Edge Function sendPush).
   */
  async notifyOwner(
    userId: string | null | undefined,
    notice: OwnerNotice,
  ): Promise<NotificationRow | null> {
    if (!userId) return null;
    const row = await this.notifications.create({
      userId,
      type: notice.type,
      title: notice.title,
      body: notice.body ?? null,
      url: notice.url ?? null,
      data: notice.data,
    });
    await this.events.emitAsync(ClientsEvents.RowChanged, {
      table: 'notifications',
      type: 'INSERT',
      row,
    } satisfies RowChangedEvent);
    await this.push.dispatch({
      id: row.id,
      user_id: row.user_id,
      type: row.type,
      title: row.title,
      body: row.body,
      url: row.url,
    });
    return row;
  }
}
