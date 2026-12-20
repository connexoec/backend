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
  createPayoutSchema,
  listPayoutsQuery,
  updatePayoutSchema,
} from './payouts.schemas.js';
import { PayoutsService } from './payouts.service.js';

@SellersAuth()
@Controller('sellers/payouts')
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  /** dataService.getPayouts */
  @Get()
  list(
    @Query({ schema: listPayoutsQuery }) q: z.infer<typeof listPayoutsQuery>,
  ) {
    return this.payouts.list(q.seller_id);
  }

  /** dataService.createPayout */
  @Post()
  create(
    @Body({ schema: createPayoutSchema })
    body: z.infer<typeof createPayoutSchema>,
  ) {
    return this.payouts.create(body);
  }

  /** dataService.updatePayout */
  @Patch(':id')
  update(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: updatePayoutSchema })
    body: z.infer<typeof updatePayoutSchema>,
  ) {
    return this.payouts.update(id, body);
  }

  /** dataService.deletePayout */
  @Delete(':id')
  remove(@Param('id', { schema: uuidParam }) id: string) {
    return this.payouts.remove(id);
  }
}
