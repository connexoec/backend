import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { blankToNull, md5MemberCode } from '../shared/codes.js';
import { RealtyLeads } from './realty.tables.js';

export const RealtyMessages = {
  notFound: 'Agencia no encontrada',
  contactRequired: 'Debes proporcionar teléfono o email',
} as const;

export interface RealtyRequestInput {
  requestType?: string | null;
  clientName?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  budgetRange?: string | null;
  paymentMethod?: string | null;
  propertyId?: string | null;
  preferredDate?: string | null;
  agentUsername?: string | null;
  memberCode?: string | null;
  sourceCampaign?: string | null;
}

const realtyCode = () =>
  'R-' +
  createHash('md5')
    .update(randomUUID())
    .digest('hex')
    .slice(0, 4)
    .toUpperCase();

/** Port de las RPC públicas de inmobiliaria. */
@Injectable()
export class RealtyPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly leads: RealtyLeads,
  ) {}

  /** get_realty_agent → [{ id, name, phone_whatsapp }] o [] */
  async agent(agencyId: string, username: string | null | undefined) {
    const rows = await this.db.$queryRaw<
      { id: string; name: string; phone_whatsapp: string | null }[]
    >`
      SELECT id, name, phone_whatsapp FROM public.realty_agents
       WHERE agency_profile_id = ${agencyId}::uuid
         AND lower(agent_username) = lower(btrim(${username ?? ''})) AND is_active = true
       LIMIT 1`;
    return rows;
  }

  /** place_realty_request → { id, tracking_code } */
  async placeRequest(agencyId: string, input: RealtyRequestInput) {
    await this.assertAgency(agencyId);
    if (!blankToNull(input.clientPhone) && !blankToNull(input.clientEmail)) {
      throw new BadRequestException(RealtyMessages.contactRequired);
    }
    const type = blankToNull(input.requestType) ?? 'cotizacion';
    const member = blankToNull(input.memberCode);
    const agentId = await this.agentId(agencyId, input.agentUsername);
    const code = md5MemberCode();

    const lead = await this.db.realtyLead.create({
      data: {
        agency_profile_id: agencyId,
        agent_id: agentId,
        request_type: type,
        tracking_code: code,
        client_name: blankToNull(input.clientName),
        client_phone: blankToNull(input.clientPhone),
        client_email: blankToNull(input.clientEmail),
        budget_range: blankToNull(input.budgetRange),
        payment_method: blankToNull(input.paymentMethod),
        property_id: input.propertyId ?? null,
        preferred_date: blankToNull(input.preferredDate),
        member_code: member ? member.toUpperCase() : null,
        source_campaign: blankToNull(input.sourceCampaign),
        status: 'recibido',
      },
    });
    await this.leads.created(lead);

    if (member) {
      await this.db.$executeRaw`
        UPDATE public.realty_clients SET visits = visits + 1
         WHERE agency_profile_id = ${agencyId}::uuid AND upper(member_code) = upper(${member})`;
    } else {
      await this.upsertClient(
        agencyId,
        input.clientName,
        input.clientEmail,
        input.clientPhone,
        type,
        true,
      );
    }
    return { id: lead.id, tracking_code: code };
  }

  /** get_realty_member */
  async member(agencyId: string, identifier: string | null | undefined) {
    const id = blankToNull(identifier);
    if (!id) return { found: false };
    const [c] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT member_code, name, is_vip, discount_percent, benefits, visits, phone, email
        FROM public.realty_clients
       WHERE agency_profile_id = ${agencyId}::uuid
         AND (upper(member_code) = upper(${id}) OR lower(email) = lower(${id}) OR phone = ${id})
       LIMIT 1`;
    if (!c?.member_code) return { found: false };
    return { found: true, ...c };
  }

  /** get_realty_request_status */
  async requestStatus(agencyId: string, code: string | null | undefined) {
    const c = blankToNull(code);
    if (!c) return { found: false };
    const [l] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT l.status, l.request_type, l.property_id, l.budget_range, l.payment_method,
             l.admin_note, l.preferred_date, l.created_at, l.tracking_code,
             (SELECT name FROM public.realty_agents ra WHERE ra.id = l.agent_id) AS agent_name
        FROM public.realty_leads l
       WHERE l.agency_profile_id = ${agencyId}::uuid AND upper(l.tracking_code) = upper(${c})
       ORDER BY l.created_at DESC LIMIT 1`;
    if (!l?.tracking_code) return { found: false };
    const property = l.property_id
      ? await this.db.realtyProperty.findUnique({
          where: { id: l.property_id as string },
          select: { title: true },
        })
      : null;
    return {
      found: true,
      status: l.status,
      request_type: l.request_type,
      property_title: property?.title ?? null,
      budget_range: l.budget_range,
      payment_method: l.payment_method,
      admin_note: l.admin_note,
      preferred_date: l.preferred_date,
      created_at: l.created_at,
      agent_name: l.agent_name,
      code: l.tracking_code,
    };
  }

  /** join_realty_club */
  async joinClub(
    agencyId: string,
    name?: string | null,
    email?: string | null,
    phone?: string | null,
  ) {
    await this.assertAgency(agencyId);
    const code = await this.upsertClient(
      agencyId,
      name,
      email,
      phone,
      'club',
      false,
    );
    const c = await this.db.realtyClient.findFirst({
      where: { agency_profile_id: agencyId, member_code: code },
      select: {
        member_code: true,
        name: true,
        is_vip: true,
        discount_percent: true,
        benefits: true,
        visits: true,
      },
    });
    return (
      c ?? {
        member_code: null,
        name: null,
        is_vip: null,
        discount_percent: null,
        benefits: null,
        visits: null,
      }
    );
  }

  /** _upsert_realty_client → código R-XXXX */
  private async upsertClient(
    agencyId: string,
    rawName: string | null | undefined,
    rawEmail: string | null | undefined,
    rawPhone: string | null | undefined,
    source: string | null,
    addVisit: boolean,
  ): Promise<string> {
    const name = blankToNull(rawName);
    const email = blankToNull(rawEmail?.toLowerCase());
    const phone = blankToNull(rawPhone);
    const [existing] = await this.db.$queryRaw<
      { id: string; member_code: string | null }[]
    >`
      SELECT id, member_code FROM public.realty_clients
       WHERE agency_profile_id = ${agencyId}::uuid
         AND ((${phone}::text IS NOT NULL AND phone = ${phone}) OR (${email}::text IS NOT NULL AND lower(email) = ${email}))
       LIMIT 1`;
    if (!existing) {
      const code = realtyCode();
      await this.db.realtyClient.create({
        data: {
          agency_profile_id: agencyId,
          name,
          email,
          phone,
          source: source ?? 'manual',
          visits: addVisit ? 1 : 0,
          member_code: code,
        },
      });
      return code;
    }
    const code = existing.member_code ?? realtyCode();
    await this.db.$executeRaw`
      UPDATE public.realty_clients
         SET name = COALESCE(name, ${name}), email = COALESCE(email, ${email}),
             phone = COALESCE(phone, ${phone}), member_code = COALESCE(member_code, ${code}),
             visits = visits + ${addVisit ? 1 : 0}
       WHERE id = ${existing.id}::uuid`;
    return code;
  }

  private async agentId(agencyId: string, username: string | null | undefined) {
    if (!blankToNull(username)) return null;
    const [agent] = await this.agent(agencyId, username);
    return agent?.id ?? null;
  }

  private async assertAgency(id: string) {
    if (!(await this.db.authUser.count({ where: { id } })))
      throw new BadRequestException(RealtyMessages.notFound);
  }
}
