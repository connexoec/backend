import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { RealtyPublicService } from './realty-public.service.js';
import { RealtyProperties } from './realty.tables.js';

const agencyParam = z.uuid();
const str = z.string().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const identifierQuery = z.object({ identifier: z.string().optional() });
const agentQuery = z.object({ username: z.string().optional() });
const clubSchema = z.object({ name: str, email: str, phone: str });
const requestSchema = z.object({
  requestType: str,
  clientName: str,
  clientPhone: str,
  clientEmail: str,
  budgetRange: str,
  paymentMethod: str,
  propertyId: z.uuid().nullish(),
  preferredDate: str,
  agentUsername: str,
  memberCode: str,
  sourceCampaign: str,
});

/** Plantilla pública de inmobiliaria. */
@ClientsAuth()
@Public()
@Controller('clients/realty/:agencyId')
export class RealtyPublicController {
  constructor(
    private readonly realty: RealtyPublicService,
    private readonly properties: RealtyProperties,
  ) {}

  /** Propiedades (anyone_reads_properties). */
  @Get('properties')
  catalog(@Param('agencyId', { schema: agencyParam }) id: string) {
    return this.properties.list(id);
  }

  /** get_realty_agent → [agente] o [] */
  @Get('agents')
  agent(
    @Param('agencyId', { schema: agencyParam }) id: string,
    @Query({ schema: agentQuery }) q: z.infer<typeof agentQuery>,
  ) {
    return this.realty.agent(id, q.username);
  }

  /** place_realty_request */
  @Post('requests')
  @HttpCode(200)
  place(
    @Param('agencyId', { schema: agencyParam }) id: string,
    @Body({ schema: requestSchema }) body: z.infer<typeof requestSchema>,
  ) {
    return this.realty.placeRequest(id, body);
  }

  /** get_realty_request_status */
  @Get('requests/status')
  status(
    @Param('agencyId', { schema: agencyParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.realty.requestStatus(id, q.code);
  }

  /** get_realty_member */
  @Get('members')
  member(
    @Param('agencyId', { schema: agencyParam }) id: string,
    @Query({ schema: identifierQuery }) q: z.infer<typeof identifierQuery>,
  ) {
    return this.realty.member(id, q.identifier);
  }

  /** join_realty_club */
  @Post('club')
  @HttpCode(200)
  join(
    @Param('agencyId', { schema: agencyParam }) id: string,
    @Body({ schema: clubSchema }) body: z.infer<typeof clubSchema>,
  ) {
    return this.realty.joinClub(id, body.name, body.email, body.phone);
  }
}
