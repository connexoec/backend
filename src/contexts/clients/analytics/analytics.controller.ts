import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth, OptionalAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { AnalyticsService } from './analytics.service.js';

const viewSchema = z.object({
  ownerId: z.uuid(),
  device: z.string().nullish(),
  referrer: z.string().nullish(),
  visitor: z.string().nullish(),
});
const clickSchema = z.object({
  ownerId: z.uuid(),
  linkId: z.uuid().nullish(),
  device: z.string().nullish(),
  visitor: z.string().nullish(),
});
const summaryQuery = z.object({
  ownerId: z.uuid(),
  days: z.coerce.number().int().default(90),
  tz: z.string().default('America/Guayaquil'),
});

@ClientsAuth()
@Controller('clients/analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** track_profile_view (público; con sesión del dueño no cuenta) */
  @OptionalAuth()
  @Post('views')
  @HttpCode(204)
  async view(
    @CurrentUser() viewer: ClientsPrincipal | undefined,
    @Body({ schema: viewSchema }) body: z.infer<typeof viewSchema>,
  ) {
    await this.analytics.trackView(body, viewer?.sub);
  }

  /** track_link_click */
  @OptionalAuth()
  @Post('clicks')
  @HttpCode(204)
  async click(
    @CurrentUser() viewer: ClientsPrincipal | undefined,
    @Body({ schema: clickSchema }) body: z.infer<typeof clickSchema>,
  ) {
    await this.analytics.trackClick(body, viewer?.sub);
  }

  /** get_profile_analytics */
  @Get()
  summary(
    @CurrentUser() user: ClientsPrincipal,
    @Query({ schema: summaryQuery }) q: z.infer<typeof summaryQuery>,
  ) {
    return this.analytics.summary(q.ownerId, user.sub, q.days, q.tz);
  }
}
