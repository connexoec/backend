import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { AcademyController } from './academy.controller.js';
import { ACADEMY_REPOSITORY } from './academy.repository.js';
import { PrismaAcademyRepository } from './prisma-academy.repository.js';

@Module({
  imports: [SellersAuthModule],
  controllers: [AcademyController],
  providers: [
    { provide: ACADEMY_REPOSITORY, useClass: PrismaAcademyRepository },
  ],
})
export class AcademyModule {}
