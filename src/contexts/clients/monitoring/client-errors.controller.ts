import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth, OptionalAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { MonitoringService } from './monitoring.service.js';

const errorSchema = z.object({
  message: z.string().nullish(),
  stack: z.string().nullish(),
  url: z.string().nullish(),
  component: z.string().nullish(),
  errorType: z.string().nullish(),
  severity: z.string().nullish(),
  userAgent: z.string().nullish(),
  lastAction: z.string().nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
});

@ClientsAuth()
@Controller('clients/errors')
export class ClientErrorsController {
  constructor(private readonly monitoring: MonitoringService) {}

  /** log_client_error → { id } (con o sin sesión) */
  @OptionalAuth()
  @Post()
  @HttpCode(200)
  async log(
    @CurrentUser() user: ClientsPrincipal | undefined,
    @Body({ schema: errorSchema }) body: z.infer<typeof errorSchema>,
  ) {
    return { id: await this.monitoring.logClientError(user?.sub, body) };
  }
}
