import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { SellersSharedModule } from '../shared/sellers-shared.module.js';
import { PrismaProfilesRepository } from './prisma-profiles.repository.js';
import { ProfilesController } from './profiles.controller.js';
import { PROFILES_REPOSITORY } from './profiles.repository.js';
import { ProfilesService } from './profiles.service.js';

@Module({
  imports: [SellersSharedModule, SellersAuthModule],
  controllers: [ProfilesController],
  providers: [
    ProfilesService,
    { provide: PROFILES_REPOSITORY, useClass: PrismaProfilesRepository },
  ],
  exports: [ProfilesService, PROFILES_REPOSITORY],
})
export class ProfilesModule {}
