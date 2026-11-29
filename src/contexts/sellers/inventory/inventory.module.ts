import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import {
  InventoryController,
  InventoryRequestsController,
} from './inventory.controller.js';
import {
  INVENTORY_REPOSITORY,
  INVENTORY_REQUESTS_REPOSITORY,
} from './inventory.repository.js';
import { InventoryService } from './inventory.service.js';
import {
  PrismaInventoryRepository,
  PrismaInventoryRequestsRepository,
} from './prisma-inventory.repository.js';

@Module({
  imports: [SellersAuthModule],
  controllers: [InventoryController, InventoryRequestsController],
  providers: [
    InventoryService,
    { provide: INVENTORY_REPOSITORY, useClass: PrismaInventoryRepository },
    {
      provide: INVENTORY_REQUESTS_REPOSITORY,
      useClass: PrismaInventoryRequestsRepository,
    },
  ],
  exports: [InventoryService, INVENTORY_REQUESTS_REPOSITORY],
})
export class InventoryModule {}
