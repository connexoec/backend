import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { ContactsController } from './contacts.controller.js';
import { ContactsService } from './contacts.service.js';

/** Contactos (leads) que dejan los visitantes del perfil. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [ContactsController],
  providers: [ContactsService],
})
export class ClientsContactsModule {}
