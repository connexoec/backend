import { Body, Controller, Get, HttpCode, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { PaymentSecretsService } from './payment-secrets.service.js';

const secretsSchema = z.object({
  payphone_token: z.string().nullable(),
  payphone_client_id: z.string().nullable(),
});

/** Credenciales PayPhone del propio negocio (gimnasio/hotel/ecom/gastro y barbería). */
@ClientsAuth()
@Controller('clients/payment-secrets')
export class PaymentSecretsController {
  constructor(private readonly secrets: PaymentSecretsService) {}

  @Get()
  async get(@CurrentUser() u: ClientsPrincipal) {
    return { secrets: await this.secrets.get('payment_secrets', u.sub) };
  }

  @Put()
  @HttpCode(204)
  async put(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: secretsSchema }) body: z.infer<typeof secretsSchema>,
  ) {
    await this.secrets.upsert('payment_secrets', u.sub, body);
  }

  @Get('barber')
  async getBarber(@CurrentUser() u: ClientsPrincipal) {
    return { secrets: await this.secrets.get('barber_payment_secrets', u.sub) };
  }

  @Put('barber')
  @HttpCode(204)
  async putBarber(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: secretsSchema }) body: z.infer<typeof secretsSchema>,
  ) {
    await this.secrets.upsert('barber_payment_secrets', u.sub, body);
  }
}
