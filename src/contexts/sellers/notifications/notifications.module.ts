import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { DomainNotificationsListener } from './domain-notifications.listener.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsGateway } from './notifications.gateway.js';
import { NOTIFICATIONS_REPOSITORY } from './notifications.repository.js';
import { NotificationsService } from './notifications.service.js';
import { PrismaNotificationsRepository } from './prisma-notifications.repository.js';

@Module({
  imports: [ProfilesModule, SellersAuthModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    DomainNotificationsListener,
    NotificationsGateway,
    {
      provide: NOTIFICATIONS_REPOSITORY,
      useClass: PrismaNotificationsRepository,
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
