import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { GymOwnerService } from './gym-owner.service.js';

const str = z.string().nullish();
const idParam = z.uuid();
const enrollSchema = z.object({
  name: str,
  phone: str,
  email: str,
  planId: z.uuid().nullish(),
  startDate: z.iso.date().nullish(),
  leadId: z.uuid().nullish(),
  source: str,
  goal: str,
});
const checkinSchema = z.object({ memberCode: str });
const renewSchema = z.object({ planId: z.uuid().nullish() });
const freezeSchema = z.object({ freeze: z.boolean() });

/** Acciones del panel del gimnasio (RPC con auth.uid()). */
@ClientsAuth()
@Controller('clients/gym')
export class GymOwnerController {
  constructor(private readonly gym: GymOwnerService) {}

  /** gym_enroll_member */
  @Post('members/enroll')
  @HttpCode(200)
  enroll(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: enrollSchema }) body: z.infer<typeof enrollSchema>,
  ) {
    return this.gym.enroll(u.sub, body);
  }

  /** gym_register_checkin */
  @Post('checkins/register')
  @HttpCode(200)
  checkin(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: checkinSchema }) body: z.infer<typeof checkinSchema>,
  ) {
    return this.gym.checkin(u.sub, body.memberCode);
  }

  /** gym_renew_member */
  @Post('members/:id/renew')
  @HttpCode(200)
  renew(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: renewSchema }) body: z.infer<typeof renewSchema>,
  ) {
    return this.gym.renew(u.sub, id, body.planId);
  }

  /** gym_set_member_freeze */
  @Post('members/:id/freeze')
  @HttpCode(200)
  freeze(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: freezeSchema }) body: z.infer<typeof freezeSchema>,
  ) {
    return this.gym.setFreeze(u.sub, id, body.freeze);
  }
}
