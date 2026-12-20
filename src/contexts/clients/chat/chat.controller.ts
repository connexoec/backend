import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { ChatService } from './chat.service.js';

const chatIdParam = z.uuid();
const messageSchema = z.object({ text: z.string().min(1) });

@ClientsAuth()
@Controller('clients/chats')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(@CurrentUser() user: ClientsPrincipal) {
    return this.chat.listChats(user.sub);
  }

  @Get(':chatId/messages')
  messages(
    @CurrentUser() user: ClientsPrincipal,
    @Param('chatId', { schema: chatIdParam }) chatId: string,
  ) {
    return this.chat.listMessages(user.sub, chatId);
  }

  @Post(':chatId/messages')
  send(
    @CurrentUser() user: ClientsPrincipal,
    @Param('chatId', { schema: chatIdParam }) chatId: string,
    @Body({ schema: messageSchema }) body: z.infer<typeof messageSchema>,
  ) {
    return this.chat.send(user.sub, chatId, body.text);
  }
}
