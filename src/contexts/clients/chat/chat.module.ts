import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ClientsChatModule {}
