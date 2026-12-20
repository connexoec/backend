import { Module } from '@nestjs/common';
import { PlatformAdminModule } from '../admin/admin.module.js';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import {
  PrismaSubscriptionsRepository,
  SUBSCRIPTIONS_REPOSITORY,
} from '../subscriptions/subscriptions.repository.js';
import { SubscriptionsController } from '../subscriptions/subscriptions.controller.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { AdminProfilesService } from './admin-profiles.service.js';
import { PrismaClientProfilesRepository } from './prisma-profiles.repository.js';
import { ClientProfilesController } from './profiles.controller.js';
import { CLIENT_PROFILES_REPOSITORY } from './profiles.repository.js';
import { ClientProfilesService } from './profiles.service.js';

/** Perfiles de negocio y sus suscripciones SaaS. */
@Module({
  imports: [ClientsAuthModule, PlatformAdminModule],
  controllers: [ClientProfilesController, SubscriptionsController],
  providers: [
    ClientProfilesService,
    AdminProfilesService,
    SubscriptionsService,
    {
      provide: CLIENT_PROFILES_REPOSITORY,
      useClass: PrismaClientProfilesRepository,
    },
    {
      provide: SUBSCRIPTIONS_REPOSITORY,
      useClass: PrismaSubscriptionsRepository,
    },
  ],
  exports: [ClientProfilesService, CLIENT_PROFILES_REPOSITORY],
})
export class ClientProfilesModule {}
