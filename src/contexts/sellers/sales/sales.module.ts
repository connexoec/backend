import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { MetricsService } from './metrics.service.js';
import { PrismaSalesRepository } from './prisma-sales.repository.js';
import { MetricsController, SalesController } from './sales.controller.js';
import { SALES_REPOSITORY } from './sales.repository.js';
import { SalesService } from './sales.service.js';

@Module({
  imports: [ProfilesModule, SellersAuthModule],
  controllers: [SalesController, MetricsController],
  providers: [
    SalesService,
    MetricsService,
    { provide: SALES_REPOSITORY, useClass: PrismaSalesRepository },
  ],
  exports: [SalesService, SALES_REPOSITORY],
})
export class SalesModule {}
