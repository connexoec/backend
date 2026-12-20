import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import {
  ACCOUNT_PROFILES_REPOSITORY,
  PrismaAccountProfilesRepository,
} from './account-profiles.repository.js';
import { AdminController } from './admin.controller.js';
import {
  ADMIN_EVENTS_REPOSITORY,
  PrismaAdminEventsRepository,
} from './admin-events.repository.js';
import { AdminEventsService } from './admin-events.service.js';
import { ADMIN_USERS_REPOSITORY } from './admin-users.repository.js';
import {
  PlatformAdminGuard,
  PlatformAdminPolicy,
} from './platform-admin.guard.js';
import { PlatformAdminsService } from './platform-admins.service.js';
import { PrismaAdminUsersRepository } from './prisma-admin-users.repository.js';
import { UserAccountsService } from './user-accounts.service.js';

/** Administración de plataforma de clients. Exporta la política y el guard de roles. */
@Module({
  imports: [ClientsAuthModule],
  controllers: [AdminController],
  providers: [
    PlatformAdminsService,
    UserAccountsService,
    AdminEventsService,
    PlatformAdminPolicy,
    PlatformAdminGuard,
    { provide: ADMIN_USERS_REPOSITORY, useClass: PrismaAdminUsersRepository },
    { provide: ADMIN_EVENTS_REPOSITORY, useClass: PrismaAdminEventsRepository },
    {
      provide: ACCOUNT_PROFILES_REPOSITORY,
      useClass: PrismaAccountProfilesRepository,
    },
  ],
  exports: [
    PlatformAdminPolicy,
    PlatformAdminGuard,
    ADMIN_USERS_REPOSITORY,
    UserAccountsService,
  ],
})
export class PlatformAdminModule {}
