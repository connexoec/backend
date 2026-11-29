import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  type OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { SellersTokenService } from '../auth/sellers-token.service.js';
import { SellersEvents } from '../shared/sellers.events.js';
import type { NotificationCreatedEvent } from './notification.types.js';

export const SELLERS_NAMESPACE = '/sellers';
export const NOTIFICATION_EVENT = 'notification';

export const notificationsRoom = (userId: string) => `notifications:${userId}`;

/**
 * Tiempo real de avisos. Reemplaza la suscripción `postgres_changes` (INSERT en
 * notifications filtrado por user_id) de Supabase Realtime. El cliente se
 * conecta con `auth: { token }` y recibe solo sus propios avisos.
 */
@WebSocketGateway({ namespace: SELLERS_NAMESPACE })
export class NotificationsGateway implements OnGatewayConnection {
  private readonly logger = new Logger(NotificationsGateway.name);

  @WebSocketServer()
  private readonly server!: Namespace;

  constructor(private readonly tokens: SellersTokenService) {}

  async handleConnection(client: Socket): Promise<void> {
    const token = (client.handshake.auth as { token?: unknown } | undefined)
      ?.token;
    const principal =
      typeof token === 'string' ? await this.tokens.verify(token) : null;
    if (!principal) {
      client.disconnect(true);
      return;
    }
    await client.join(notificationsRoom(principal.sub));
  }

  @OnEvent(SellersEvents.NotificationCreated)
  broadcast({ notification }: NotificationCreatedEvent): void {
    try {
      this.server
        .to(notificationsRoom(notification.user_id))
        .emit(NOTIFICATION_EVENT, notification);
    } catch (error) {
      this.logger.warn(
        `No se pudo emitir el aviso en tiempo real: ${String(error)}`,
      );
    }
  }
}
