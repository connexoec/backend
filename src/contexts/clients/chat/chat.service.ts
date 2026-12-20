import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { ClientsEvents } from '../shared/clients.events.js';
import type { RowChangedEvent } from '../shared/row-changed.event.js';

/**
 * Chats entre usuarios. Políticas originales: cada uno ve los chats en los que
 * participa y sus mensajes; solo puede enviar mensajes a su nombre.
 * El `update` de `lastMessage` del frontend no se migra: esa columna no existe
 * en la tabla, así que en Supabase tampoco tenía efecto.
 */
@Injectable()
export class ChatService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {}

  /** `.contains('participants', [user.id])` */
  listChats(userId: string) {
    return this.db.chat.findMany({ where: { participants: { has: userId } } });
  }

  /** Mensajes de un chat propio, en orden de llegada. Ajeno → lista vacía (RLS). */
  async listMessages(userId: string, chatId: string) {
    const chat = await this.db.chat.findFirst({
      where: { id: chatId, participants: { has: userId } },
    });
    if (!chat) return [];
    return this.db.message.findMany({
      where: { chatId },
      orderBy: { created_at: 'asc' },
    });
  }

  /** Envía un mensaje y avisa al resto de participantes (antes tg_notify_messages). */
  async send(userId: string, chatId: string, text: string) {
    const message = await this.db.message.create({
      data: { chatId, senderId: userId, text },
    });
    await this.events.emitAsync(ClientsEvents.RowChanged, {
      table: 'messages',
      type: 'INSERT',
      row: message,
    } satisfies RowChangedEvent);

    const chat = await this.db.chat.findUnique({ where: { id: chatId } });
    for (const participant of chat?.participants ?? []) {
      if (participant === message.senderId) continue;
      await this.notifications.notifyOwner(participant, {
        type: 'message',
        title: 'Nuevo mensaje 💬',
        body: (message.text ?? '').slice(0, 120),
        url: '?tab=chat',
        data: { chatId },
      });
    }
    return message;
  }
}
