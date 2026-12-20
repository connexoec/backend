import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import {
  RequirePlatformAdmin,
  RequirePlatformSuperAdmin,
} from '../admin/platform-admin.guard.js';
import { ClientsAuth, OptionalAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { SubscriptionsService } from './subscriptions.service.js';

const userIdParam = z.uuid();
const idsQuery = z.object({
  userIds: z
    .string()
    .transform((v) => v.split(',').filter(Boolean))
    .pipe(z.array(z.uuid())),
});
const createTrialSchema = z.object({
  sourceCampaign: z.string().nullish(),
  trialDays: z.number().int().default(180),
});
const setTrialSchema = z.object({
  trialDays: z.number().int().default(180),
  sourceCampaign: z.string().nullish(),
});
const convertSchema = z.object({
  planType: z.string(),
  adminId: z.uuid().nullish(),
});

@Controller('clients')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  /** subscriptions del usuario: solo la ve el dueño o un admin (si no, null). */
  @ClientsAuth()
  @OptionalAuth()
  @Get('subscriptions/:userId')
  async get(
    @Param('userId', { schema: userIdParam }) userId: string,
    @CurrentUser() viewer: ClientsPrincipal | undefined,
  ) {
    return {
      subscription: await this.subscriptions.getForViewer(userId, viewer?.sub),
    };
  }

  /** `.in('user_id', ids)` del panel Super Admin. */
  @RequirePlatformAdmin()
  @Get('admin/subscriptions')
  list(@Query({ schema: idsQuery }) q: z.infer<typeof idsQuery>) {
    return this.subscriptions.listByUsers(q.userIds);
  }

  /** create_trial_subscription */
  @RequirePlatformAdmin()
  @Post('admin/subscriptions/:userId/trial')
  @HttpCode(204)
  async createTrial(
    @Param('userId', { schema: userIdParam }) userId: string,
    @Body({ schema: createTrialSchema })
    body: z.infer<typeof createTrialSchema>,
  ) {
    await this.subscriptions.createTrial(
      userId,
      body.sourceCampaign,
      body.trialDays,
    );
  }

  /** set_user_trial */
  @RequirePlatformAdmin()
  @Put('admin/subscriptions/:userId/trial')
  setTrial(
    @Param('userId', { schema: userIdParam }) userId: string,
    @Body({ schema: setTrialSchema }) body: z.infer<typeof setTrialSchema>,
  ) {
    return this.subscriptions.setTrial(
      userId,
      body.trialDays,
      body.sourceCampaign,
    );
  }

  /** convert_trial_to_paid */
  @RequirePlatformAdmin()
  @Post('admin/subscriptions/:userId/convert')
  convert(
    @CurrentUser() actor: ClientsPrincipal,
    @Param('userId', { schema: userIdParam }) userId: string,
    @Body({ schema: convertSchema }) body: z.infer<typeof convertSchema>,
  ) {
    return this.subscriptions.convertToPaid(
      actor.sub,
      userId,
      body.planType,
      body.adminId,
    );
  }

  /** expire_trials → { count } */
  @RequirePlatformSuperAdmin()
  @Post('admin/subscriptions/expire')
  @HttpCode(200)
  async expire() {
    return { count: await this.subscriptions.expireTrials() };
  }
}
