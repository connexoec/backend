import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { LoyaltyPublicService } from './loyalty-public.service.js';

const ownerParam = z.uuid();
const recordsQuery = z.object({ memberCode: z.string().optional() });
const planQuery = z.object({
  identifier: z.string().optional(),
  system: z.string().optional(),
});

/** Carnet del socio: historial clínico/veterinario y planes de pago. */
@ClientsAuth()
@Public()
@Controller('clients/loyalty/:ownerId')
export class LoyaltyPublicController {
  constructor(private readonly loyalty: LoyaltyPublicService) {}

  /** get_medical_records */
  @Get('medical-records')
  medical(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Query({ schema: recordsQuery }) q: z.infer<typeof recordsQuery>,
  ) {
    return this.loyalty.records('medical', id, q.memberCode);
  }

  /** get_petcare_records */
  @Get('petcare-records')
  petcare(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Query({ schema: recordsQuery }) q: z.infer<typeof recordsQuery>,
  ) {
    return this.loyalty.records('petcare', id, q.memberCode);
  }

  /** get_member_plan */
  @Get('member-plan')
  memberPlan(
    @Param('ownerId', { schema: ownerParam }) id: string,
    @Query({ schema: planQuery }) q: z.infer<typeof planQuery>,
  ) {
    return this.loyalty.memberPlan(id, q.identifier, q.system);
  }
}
