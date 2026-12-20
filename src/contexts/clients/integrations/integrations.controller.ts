import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { CatalogExtractionService } from './catalog-extraction.service.js';
import {
  type PayphoneChargeInput,
  PayphoneService,
} from './payphone.service.js';

/** Antiguas Edge Functions públicas de clients (mismo cuerpo y misma respuesta). */
@ClientsAuth()
@Public()
@Controller('clients/functions')
export class IntegrationsController {
  constructor(
    private readonly payphone: PayphoneService,
    private readonly catalog: CatalogExtractionService,
  ) {}

  /** payphone-process */
  @Post('payphone-process')
  async payphoneProcess(
    @Body() body: PayphoneChargeInput,
    @Headers('origin') origin: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const outcome = await this.payphone.charge(body ?? {}, origin ?? '');
    res.status(outcome.status);
    return outcome.body;
  }

  /** extractCatalog */
  @Post('extractCatalog')
  @HttpCode(200)
  extractCatalog(@Body() body: unknown) {
    return this.catalog.extract(body);
  }
}
