import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { SalesModule } from '../sales/sales.module.js';
import { SellersSharedModule } from '../shared/sellers-shared.module.js';
import { AdminController } from './admin.controller.js';
import { DataPurgeService } from './data-purge.service.js';
import { RANDOM, ScenarioSeederService } from './scenario-seeder.service.js';

@Module({
  imports: [
    SellersAuthModule,
    SellersSharedModule,
    ProfilesModule,
    SalesModule,
    InventoryModule,
  ],
  controllers: [AdminController],
  providers: [
    DataPurgeService,
    ScenarioSeederService,
    { provide: RANDOM, useValue: Math.random },
  ],
})
export class AdminModule {}
