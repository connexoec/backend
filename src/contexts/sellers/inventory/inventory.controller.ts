import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import { uuidParam } from '../profiles/profiles.schemas.js';
import {
  addItemSchema,
  createRequestSchema,
  editItemSchema,
  listInventoryQuery,
  listRequestsQuery,
  requestStatusSchema,
  stockSchema,
} from './inventory.schemas.js';
import { InventoryService } from './inventory.service.js';

@SellersAuth()
@Controller('sellers/inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  /** dataService.getInventory */
  @Get()
  list(
    @Query({ schema: listInventoryQuery })
    q: z.infer<typeof listInventoryQuery>,
  ) {
    return this.inventory.list(q.sede);
  }

  /** dataService.addInventoryItem */
  @Post()
  add(@Body({ schema: addItemSchema }) body: z.infer<typeof addItemSchema>) {
    return this.inventory.add(body);
  }

  /** dataService.editInventoryItem */
  @Patch(':id')
  edit(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: editItemSchema }) body: z.infer<typeof editItemSchema>,
  ) {
    return this.inventory.edit(id, body);
  }

  /** dataService.deleteInventoryItem */
  @Delete(':id')
  remove(@Param('id', { schema: uuidParam }) id: string) {
    return this.inventory.remove(id);
  }

  /** dataService.updateInventoryStock */
  @Post(':id/stock')
  stock(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: stockSchema }) body: z.infer<typeof stockSchema>,
  ) {
    return this.inventory.updateStock(id, body.quantity, body.type);
  }
}

@SellersAuth()
@Controller('sellers/inventory-requests')
export class InventoryRequestsController {
  constructor(private readonly inventory: InventoryService) {}

  /** dataService.getInventoryRequests */
  @Get()
  list(
    @Query({ schema: listRequestsQuery }) q: z.infer<typeof listRequestsQuery>,
  ) {
    return this.inventory.listRequests(q.distributorId);
  }

  /** dataService.createInventoryRequest */
  @Post()
  create(
    @Body({ schema: createRequestSchema })
    body: z.infer<typeof createRequestSchema>,
  ) {
    return this.inventory.createRequest(
      body.distributorId,
      body.items,
      body.notes ?? '',
    );
  }

  /** dataService.updateRequestStatus */
  @Patch(':id/status')
  updateStatus(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: requestStatusSchema })
    body: z.infer<typeof requestStatusSchema>,
  ) {
    return this.inventory.updateRequestStatus(id, body.status);
  }
}
