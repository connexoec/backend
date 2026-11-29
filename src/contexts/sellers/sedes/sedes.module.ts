import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { SellersSharedModule } from '../shared/sellers-shared.module.js';
import { PrismaSedesRepository } from './prisma-sedes.repository.js';
import { SedesController } from './sedes.controller.js';
import { SEDES_REPOSITORY } from './sedes.repository.js';
import { SedesService } from './sedes.service.js';

@Module({
  imports: [SellersAuthModule, SellersSharedModule],
  controllers: [SedesController],
  providers: [
    SedesService,
    { provide: SEDES_REPOSITORY, useClass: PrismaSedesRepository },
  ],
})
export class SedesModule {}
