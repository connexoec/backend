import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { SublimaPublicService } from './sublima-public.service.js';
import { SublimaProducts } from './sublima.tables.js';

const factoryParam = z.uuid();
const str = z.string().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const identifierQuery = z.object({ identifier: z.string().optional() });
const clubSchema = z.object({
  name: str,
  company: str,
  email: str,
  phone: str,
});
const orderSchema = z.object({
  requestType: str,
  clientName: str,
  clientPhone: str,
  clientEmail: str,
  clientCompany: str,
  items: z.unknown().optional(),
  otherItems: str,
  technique: str,
  notes: str,
  neededDate: str,
  estimatedTotal: z.number().nullish(),
  memberCode: str,
  sourceCampaign: str,
});

/** Plantilla pública de sublimados. */
@ClientsAuth()
@Public()
@Controller('clients/sublima/:factoryId')
export class SublimaPublicController {
  constructor(
    private readonly sublima: SublimaPublicService,
    private readonly products: SublimaProducts,
  ) {}

  /** Catálogo (anyone_reads_sublima_products). */
  @Get('products')
  catalog(@Param('factoryId', { schema: factoryParam }) id: string) {
    return this.products.list(id);
  }

  /** place_sublima_order */
  @Post('orders')
  @HttpCode(200)
  place(
    @Param('factoryId', { schema: factoryParam }) id: string,
    @Body({ schema: orderSchema }) body: z.infer<typeof orderSchema>,
  ) {
    return this.sublima.placeOrder(id, body);
  }

  /** get_sublima_order_status */
  @Get('orders/status')
  status(
    @Param('factoryId', { schema: factoryParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.sublima.orderStatus(id, q.code);
  }

  /** get_sublima_member */
  @Get('members')
  member(
    @Param('factoryId', { schema: factoryParam }) id: string,
    @Query({ schema: identifierQuery }) q: z.infer<typeof identifierQuery>,
  ) {
    return this.sublima.member(id, q.identifier);
  }

  /** join_sublima_club */
  @Post('club')
  @HttpCode(200)
  join(
    @Param('factoryId', { schema: factoryParam }) id: string,
    @Body({ schema: clubSchema }) body: z.infer<typeof clubSchema>,
  ) {
    return this.sublima.joinClub(id, body);
  }
}
