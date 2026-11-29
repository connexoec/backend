import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import { uuidParam } from '../profiles/profiles.schemas.js';
import { MetricsService } from './metrics.service.js';
import {
  countSalesQuery,
  deleteSaleQuery,
  listSalesQuery,
  registerSaleSchema,
  teamCountQuery,
  teamSalesQuery,
  updateSaleSchema,
} from './sales.schemas.js';
import { SalesService } from './sales.service.js';

@SellersAuth()
@Controller('sellers/sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  /** dataService.registerSale */
  @Post()
  register(
    @Body({ schema: registerSaleSchema })
    body: z.infer<typeof registerSaleSchema>,
  ) {
    return this.sales.register(body);
  }

  /** dataService.getSales */
  @Get()
  list(@Query({ schema: listSalesQuery }) q: z.infer<typeof listSalesQuery>) {
    return this.sales.list(q.sellerId, q.desde);
  }

  /** dataService.countSales */
  @Get('count')
  async count(
    @Query({ schema: countSalesQuery }) q: z.infer<typeof countSalesQuery>,
  ) {
    return { count: await this.sales.count(q.sellerId) };
  }

  /** dataService.getSalesForTeam */
  @Get('team')
  team(@Query({ schema: teamSalesQuery }) q: z.infer<typeof teamSalesQuery>) {
    return this.sales.listForTeam(q.userId, q.role, q.desde);
  }

  /** dataService.countSalesForTeam */
  @Get('team/count')
  async teamCount(
    @Query({ schema: teamCountQuery }) q: z.infer<typeof teamCountQuery>,
  ) {
    return { count: await this.sales.countForTeam(q.userId, q.role) };
  }

  /** dataService.updateSale */
  @Patch(':id')
  update(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: updateSaleSchema }) body: z.infer<typeof updateSaleSchema>,
  ) {
    return this.sales.update(id, body);
  }

  /** dataService.deleteSale */
  @Delete(':id')
  remove(
    @Param('id', { schema: uuidParam }) id: string,
    @Query({ schema: deleteSaleQuery }) q: z.infer<typeof deleteSaleQuery>,
  ) {
    return this.sales.delete(id, q.userId);
  }
}

@SellersAuth()
@Controller('sellers/profiles')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  /** dataService.getMetrics (calcMetrics) */
  @Get(':id/metrics')
  async get(@Param('id', { schema: uuidParam }) id: string) {
    const metrics = await this.metrics.forProfileId(id);
    if (!metrics) throw new NotFoundException('Perfil no encontrado');
    return metrics;
  }
}
