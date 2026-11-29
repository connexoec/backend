import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import {
  PUSH_SUBSCRIPTIONS_REPOSITORY,
  type PushSubscriptionsRepository,
} from './push-subscriptions.repository.js';

const upsertSchema = z.object({
  user_id: z.uuid(),
  endpoint: z.string().min(1),
  p256dh: z.string().min(1),
  auth: z.string().min(1),
  user_agent: z.string().nullish(),
});

const deleteQuery = z.object({
  endpoint: z.string().min(1),
  userId: z.uuid().optional(),
});
const existsQuery = z.object({ endpoint: z.string().min(1), userId: z.uuid() });

/** Suscripciones Web Push (antes: sellers/src/lib/push.js contra Supabase). */
@SellersAuth()
@Controller('sellers/push-subscriptions')
export class PushSubscriptionsController {
  constructor(
    @Inject(PUSH_SUBSCRIPTIONS_REPOSITORY)
    private readonly subscriptions: PushSubscriptionsRepository,
  ) {}

  /** enablePush: upsert por (user_id, endpoint). */
  @Put()
  async upsert(
    @Body({ schema: upsertSchema }) body: z.infer<typeof upsertSchema>,
  ) {
    await this.subscriptions.upsert(body);
    return { ok: true };
  }

  /** enablePush (llave vieja) / disablePush. */
  @Delete()
  @HttpCode(204)
  async remove(@Query({ schema: deleteQuery }) q: z.infer<typeof deleteQuery>) {
    await this.subscriptions.deleteByEndpoint(q.endpoint, q.userId);
  }

  /** isPushActive */
  @Get('exists')
  async exists(@Query({ schema: existsQuery }) q: z.infer<typeof existsQuery>) {
    return { exists: await this.subscriptions.exists(q.userId, q.endpoint) };
  }
}
