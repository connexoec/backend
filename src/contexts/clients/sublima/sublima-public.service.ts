import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { blankToNull, md5MemberCode } from '../shared/codes.js';
import { SublimaOrders } from './sublima.tables.js';

export const SublimaMessages = {
  notFound: 'Negocio no encontrado',
  contactRequired: 'Debes proporcionar teléfono o email',
  contactRequiredClub: 'Debes proporcionar email o teléfono',
  itemsRequired: 'Agrega al menos un artículo al pedido',
} as const;

export interface SublimaOrderInput {
  requestType?: string | null;
  clientName?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  clientCompany?: string | null;
  items?: unknown;
  otherItems?: string | null;
  technique?: string | null;
  notes?: string | null;
  neededDate?: string | null;
  estimatedTotal?: number | null;
  memberCode?: string | null;
  sourceCampaign?: string | null;
}

const prefixedCode = (prefix: string) =>
  prefix +
  createHash('md5')
    .update(randomUUID())
    .digest('hex')
    .slice(0, 4)
    .toUpperCase();

/** Port de las RPC públicas de sublimados (taller textil). */
@Injectable()
export class SublimaPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly orders: SublimaOrders,
  ) {}

  /** place_sublima_order → { id, tracking_code } */
  async placeOrder(factoryId: string, input: SublimaOrderInput) {
    await this.assertBusiness(factoryId);
    if (!blankToNull(input.clientPhone) && !blankToNull(input.clientEmail)) {
      throw new BadRequestException(SublimaMessages.contactRequired);
    }
    const items = Array.isArray(input.items) ? input.items : [];
    if (items.length === 0 && !blankToNull(input.otherItems)) {
      throw new BadRequestException(SublimaMessages.itemsRequired);
    }
    const type = blankToNull(input.requestType) ?? 'mayorista';
    const member = blankToNull(input.memberCode);
    const code = md5MemberCode();

    const order = await this.db.sublimaOrder.create({
      data: {
        factory_profile_id: factoryId,
        tracking_code: code,
        request_type: type,
        client_name: blankToNull(input.clientName),
        client_phone: blankToNull(input.clientPhone),
        client_email: blankToNull(input.clientEmail),
        client_company: blankToNull(input.clientCompany),
        items: (input.items ?? []) as Prisma.InputJsonValue,
        other_items: blankToNull(input.otherItems),
        technique: blankToNull(input.technique),
        notes: blankToNull(input.notes),
        needed_date: blankToNull(input.neededDate),
        estimated_total: input.estimatedTotal ?? null,
        member_code: member ? member.toUpperCase() : null,
        source_campaign: blankToNull(input.sourceCampaign),
        status: 'recibido',
      },
    });
    await this.orders.created(order);

    if (member) {
      await this.db.$executeRaw`
        UPDATE public.sublima_clients SET orders_count = orders_count + 1
         WHERE factory_profile_id = ${factoryId}::uuid AND upper(member_code) = upper(${member})`;
    } else {
      await this.upsertClient(
        factoryId,
        input.clientName,
        input.clientCompany,
        input.clientEmail,
        input.clientPhone,
        type,
        true,
      );
    }
    return { id: order.id, tracking_code: code };
  }

  /** get_sublima_member */
  async member(factoryId: string, identifier: string | null | undefined) {
    const id = blankToNull(identifier);
    if (!id) return { found: false };
    const [c] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT member_code, name, company, client_type, is_vip, discount_percent, benefits,
             orders_count, phone, email
        FROM public.sublima_clients
       WHERE factory_profile_id = ${factoryId}::uuid
         AND (upper(member_code) = upper(${id}) OR lower(email) = lower(${id}) OR phone = ${id})
       LIMIT 1`;
    if (!c?.member_code) return { found: false };
    return { found: true, ...c };
  }

  /** get_sublima_order_status */
  async orderStatus(factoryId: string, code: string | null | undefined) {
    const c = blankToNull(code);
    if (!c) return { found: false };
    const [o] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT status, request_type, items, other_items, technique, estimated_total, quoted_total,
             payment_status, admin_note, needed_date, created_at, tracking_code, client_name
        FROM public.sublima_orders
       WHERE factory_profile_id = ${factoryId}::uuid AND upper(tracking_code) = upper(${c})
       ORDER BY created_at DESC LIMIT 1`;
    if (!o?.tracking_code) return { found: false };
    const { tracking_code, ...rest } = o;
    return { found: true, ...rest, code: tracking_code };
  }

  /** join_sublima_club */
  async joinClub(
    factoryId: string,
    input: {
      name?: string | null;
      company?: string | null;
      email?: string | null;
      phone?: string | null;
    },
  ) {
    await this.assertBusiness(factoryId);
    if (!blankToNull(input.email) && !blankToNull(input.phone)) {
      throw new BadRequestException(SublimaMessages.contactRequiredClub);
    }
    const code = await this.upsertClient(
      factoryId,
      input.name,
      input.company,
      input.email,
      input.phone,
      'club',
      false,
    );
    const c = await this.db.sublimaClient.findFirst({
      where: { factory_profile_id: factoryId, member_code: code },
      select: {
        member_code: true,
        name: true,
        company: true,
        is_vip: true,
        discount_percent: true,
        benefits: true,
        orders_count: true,
      },
    });
    return (
      c ?? {
        member_code: null,
        name: null,
        company: null,
        is_vip: null,
        discount_percent: null,
        benefits: null,
        orders_count: null,
      }
    );
  }

  /** _upsert_sublima_client → código de socio S-XXXX */
  private async upsertClient(
    factoryId: string,
    rawName: string | null | undefined,
    rawCompany: string | null | undefined,
    rawEmail: string | null | undefined,
    rawPhone: string | null | undefined,
    source: string | null,
    addOrder: boolean,
  ): Promise<string> {
    const name = blankToNull(rawName);
    const company = blankToNull(rawCompany);
    const email = blankToNull(rawEmail?.toLowerCase());
    const phone = blankToNull(rawPhone);
    const [existing] = await this.db.$queryRaw<
      { id: string; member_code: string | null }[]
    >`
      SELECT id, member_code FROM public.sublima_clients
       WHERE factory_profile_id = ${factoryId}::uuid
         AND ((${phone}::text IS NOT NULL AND phone = ${phone}) OR (${email}::text IS NOT NULL AND lower(email) = ${email}))
       LIMIT 1`;
    if (!existing) {
      const code = prefixedCode('S-');
      await this.db.sublimaClient.create({
        data: {
          factory_profile_id: factoryId,
          name,
          company,
          client_type: company ? 'empresa' : 'persona',
          email,
          phone,
          source: source ?? 'manual',
          orders_count: addOrder ? 1 : 0,
          member_code: code,
        },
      });
      return code;
    }
    const code = existing.member_code ?? prefixedCode('S-');
    await this.db.$executeRaw`
      UPDATE public.sublima_clients
         SET name = COALESCE(name, ${name}), company = COALESCE(company, ${company}),
             email = COALESCE(email, ${email}), phone = COALESCE(phone, ${phone}),
             member_code = COALESCE(member_code, ${code}),
             orders_count = orders_count + ${addOrder ? 1 : 0}
       WHERE id = ${existing.id}::uuid`;
    return code;
  }

  private async assertBusiness(id: string) {
    if (!(await this.db.authUser.count({ where: { id } })))
      throw new BadRequestException(SublimaMessages.notFound);
  }
}
