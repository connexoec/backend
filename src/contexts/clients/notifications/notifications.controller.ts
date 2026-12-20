import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { ClientNotificationsService } from './notifications.service.js';
import { PushDevicesService } from './push-devices.service.js';

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(40),
});
const deviceSchema = z.object({
  endpoint: z.string(),
  p256dh: z.string().min(1),
  auth: z.string().min(1),
  user_agent: z.string().nullish(),
});
const endpointQuery = z.object({ endpoint: z.string().min(1) });

@ClientsAuth()
@Controller('clients')
export class ClientNotificationsController {
  constructor(
    private readonly notifications: ClientNotificationsService,
    private readonly devices: PushDevicesService,
  ) {}

  /** Mis avisos, más recientes primero. */
  @Get('notifications')
  list(
    @CurrentUser() user: ClientsPrincipal,
    @Query({ schema: listQuery }) q: z.infer<typeof listQuery>,
  ) {
    return this.notifications.list(user.sub, q.limit);
  }

  /** `update({ read: true }).eq('user_id', …).eq('read', false)` */
  @Post('notifications/read')
  @HttpCode(204)
  async markRead(@CurrentUser() user: ClientsPrincipal) {
    await this.notifications.markAllRead(user.sub);
  }

  /** Alta o actualización de la suscripción push de este dispositivo. */
  @Put('push/subscriptions')
  @HttpCode(204)
  async register(
    @CurrentUser() user: ClientsPrincipal,
    @Body({ schema: deviceSchema }) body: z.infer<typeof deviceSchema>,
  ) {
    await this.devices.register({
      userId: user.sub,
      endpoint: body.endpoint,
      p256dh: body.p256dh,
      auth: body.auth,
      userAgent: body.user_agent,
    });
  }

  /** Quita la suscripción propia de este dispositivo. */
  @Delete('push/subscriptions')
  @HttpCode(204)
  async unregister(
    @CurrentUser() user: ClientsPrincipal,
    @Query({ schema: endpointQuery }) q: z.infer<typeof endpointQuery>,
  ) {
    await this.devices.unregister(user.sub, q.endpoint);
  }

  /** list_push_device_accounts */
  @Get('push/devices/accounts')
  accounts(
    @CurrentUser() user: ClientsPrincipal,
    @Query({ schema: endpointQuery }) q: z.infer<typeof endpointQuery>,
  ) {
    return this.devices.accounts(user.sub, q.endpoint);
  }

  /** release_push_device_account → { released } */
  @Delete('push/devices/accounts/:userId')
  async release(
    @CurrentUser() user: ClientsPrincipal,
    @Param('userId', { schema: z.uuid() }) otherUserId: string,
    @Query({ schema: endpointQuery }) q: z.infer<typeof endpointQuery>,
  ) {
    return {
      released: await this.devices.release(user.sub, q.endpoint, otherUserId),
    };
  }
}
