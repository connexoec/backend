import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import { NotificationsService } from './notifications.service.js';

const listQuery = z.object({
  userId: z.uuid(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

const payloadShape = {
  type: z.string(),
  title: z.string(),
  body: z.string().nullish(),
  url: z.string().nullish(),
  data: z.record(z.string(), z.unknown()).nullish(),
  dedupeKey: z.string().nullish(),
};

const notifySchema = z.object({ userId: z.uuid(), ...payloadShape });
const notifyAdminsSchema = z.object({
  ...payloadShape,
  exceptUserId: z.uuid().nullish(),
});
const markReadSchema = z.object({ userId: z.uuid() });

@SellersAuth()
@Controller('sellers/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** dataService.getNotifications */
  @Get()
  list(@Query({ schema: listQuery }) q: z.infer<typeof listQuery>) {
    return this.notifications.list(q.userId, q.limit);
  }

  /** dataService.notify → { notification } o { notification: null } si ya se avisó. */
  @Post()
  async notify(
    @Body({ schema: notifySchema }) body: z.infer<typeof notifySchema>,
  ) {
    const { userId, ...input } = body;
    return { notification: await this.notifications.notify(userId, input) };
  }

  /** dataService.notifySuperAdmins → { count } */
  @Post('super-admins')
  async notifySuperAdmins(
    @Body({ schema: notifyAdminsSchema })
    body: z.infer<typeof notifyAdminsSchema>,
  ) {
    const { exceptUserId, ...input } = body;
    return {
      count: await this.notifications.notifySuperAdmins(input, exceptUserId),
    };
  }

  /** dataService.markNotificationsRead */
  @Post('read')
  @HttpCode(204)
  async markRead(
    @Body({ schema: markReadSchema }) body: z.infer<typeof markReadSchema>,
  ) {
    await this.notifications.markAllRead(body.userId);
  }
}
