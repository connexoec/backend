import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { ClientsTokenService } from '../auth/clients-token.service.js';
import { ClientsEvents } from '../shared/clients.events.js';
import type { RowChangedEvent } from '../shared/row-changed.event.js';
import {
  OWNER_REALTIME_TABLES,
  parseFilter,
  type RealtimeFilter,
} from './realtime-tables.js';

export const CLIENTS_NAMESPACE = '/clients';
export const CHANGE_EVENT = 'postgres_changes';

interface Subscription {
  id: string;
  table: string;
  event: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  filter: RealtimeFilter | null;
}

interface SocketData {
  userId: string;
  subscriptions: Subscription[];
}

interface SubscribeRequest {
  table?: string;
  event?: Subscription['event'];
  filter?: string;
}

const tableRoom = (table: string) => `table:${table}`;

/**
 * Tiempo real de clients (reemplaza a Supabase Realtime `postgres_changes`).
 * Cada cambio llega con el mismo payload que Supabase: { schema, table,
 * eventType, new, old, commit_timestamp }.
 */
@WebSocketGateway({ namespace: CLIENTS_NAMESPACE })
export class ClientsRealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(ClientsRealtimeGateway.name);

  @WebSocketServer()
  private readonly server!: Namespace;

  constructor(
    private readonly tokens: ClientsTokenService,
    private readonly db: ClientsPrismaService,
  ) {}

  async handleConnection(client: Socket) {
    const token = (client.handshake.auth as { token?: unknown } | undefined)
      ?.token;
    const principal =
      typeof token === 'string' ? await this.tokens.verify(token) : null;
    if (!principal) {
      client.disconnect(true);
      return;
    }
    client.data = {
      userId: principal.sub,
      subscriptions: [],
    } satisfies SocketData;
  }

  /** → { ok, id } o { ok: false, error } */
  @SubscribeMessage('subscribe')
  async subscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: SubscribeRequest,
  ) {
    const data = client.data as SocketData;
    const table = body?.table ?? '';
    const filter = parseFilter(body?.filter);
    const allowed = await this.canSubscribe(data.userId, table, filter);
    if (!allowed) return { ok: false, error: 'subscription_not_allowed' };

    const subscription: Subscription = {
      id: randomUUID(),
      table,
      event: body.event ?? '*',
      filter,
    };
    data.subscriptions.push(subscription);
    await client.join(tableRoom(table));
    return { ok: true, id: subscription.id };
  }

  @SubscribeMessage('unsubscribe')
  unsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { id?: string },
  ) {
    const data = client.data as SocketData;
    data.subscriptions = data.subscriptions.filter((s) => s.id !== body?.id);
    return { ok: true };
  }

  @OnEvent(ClientsEvents.RowChanged)
  async broadcast(change: RowChangedEvent) {
    try {
      const sockets = await this.server
        .in(tableRoom(change.table))
        .fetchSockets();
      const payload = {
        schema: 'public',
        table: change.table,
        commit_timestamp: new Date().toISOString(),
        eventType: change.type,
        new: change.type === 'DELETE' ? {} : change.row,
        old: change.old ?? {},
        errors: null,
      };
      for (const socket of sockets) {
        const data = socket.data as SocketData;
        const matches = data.subscriptions.filter(
          (s) =>
            s.table === change.table &&
            (s.event === '*' || s.event === change.type) &&
            this.visible(change, s, data.userId),
        );
        for (const s of matches)
          socket.emit(CHANGE_EVENT, { subscription: s.id, ...payload });
      }
    } catch (error) {
      this.logger.warn(
        `No se pudo emitir el cambio de ${change.table}: ${String(error)}`,
      );
    }
  }

  /** Mismo alcance que la política de lectura de cada tabla. */
  private async canSubscribe(
    userId: string,
    table: string,
    filter: RealtimeFilter | null,
  ) {
    const ownerColumn = OWNER_REALTIME_TABLES[table];
    if (ownerColumn)
      return filter?.column === ownerColumn && filter.value === userId;
    if (table === 'chats') return !filter;
    if (table === 'messages') {
      if (filter?.column !== 'chatId') return false;
      return (
        (await this.db.chat.count({
          where: { id: filter.value, participants: { has: userId } },
        })) > 0
      );
    }
    return false;
  }

  private visible(change: RowChangedEvent, s: Subscription, userId: string) {
    const row = change.row as Record<string, unknown>;
    if (s.filter && String(row[s.filter.column]) !== s.filter.value)
      return false;
    if (change.table === 'chats') {
      return (
        Array.isArray(row.participants) && row.participants.includes(userId)
      );
    }
    return true;
  }
}
