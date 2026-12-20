import { Body, Controller, Headers, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { KodaConfig } from './koda.config.js';
import { type BridgeResult, KodaIntakeService } from './koda-intake.service.js';
import { type Json, safeEqual, VERSION_CONTRATO } from './koda-text.js';
import { KodaWhatsappService } from './koda-whatsapp.service.js';

/**
 * Puente KODA → Connexo (antes Edge Functions kodaIntake y kodaWhatsApp).
 * Sin JWT: se autentica con el secreto compartido `x-koda-secret`.
 */
@ClientsAuth()
@Public()
@Controller('clients/functions')
export class KodaBridgeController {
  constructor(
    private readonly config: KodaConfig,
    private readonly intake: KodaIntakeService,
    private readonly whatsapp: KodaWhatsappService,
  ) {}

  @Post('kodaIntake')
  kodaIntake(
    @Headers('x-koda-secret') secret: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run(secret, body, res, (b) => this.intake.handle(b));
  }

  @Post('kodaWhatsApp')
  kodaWhatsApp(
    @Headers('x-koda-secret') secret: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run(secret, body, res, (b) => this.whatsapp.handle(b));
  }

  private async run(
    secret: string | undefined,
    raw: unknown,
    res: Response,
    handler: (body: Json) => Promise<BridgeResult>,
  ) {
    const expected = this.config.bridgeSecret;
    let result: BridgeResult;
    if (!expected || !safeEqual(secret ?? '', expected)) {
      result = { status: 401, body: { error: 'No autorizado.' } };
    } else {
      const body = (raw && typeof raw === 'object' ? raw : {}) as Json;
      if (body.v !== VERSION_CONTRATO) {
        result = {
          status: 400,
          body: {
            error: `Versión de contrato no soportada (se espera ${VERSION_CONTRATO}).`,
          },
        };
      } else {
        try {
          result = await handler(body);
        } catch (e) {
          result = {
            status: 500,
            body: { error: e instanceof Error ? e.message : String(e) },
          };
        }
      }
    }
    res.status(result.status);
    return result.body;
  }
}
