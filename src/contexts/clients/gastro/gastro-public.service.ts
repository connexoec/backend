import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { parseDateOnlyInputs } from '../../../core/http/date-only-fields.js';
import {
  ALPHANUMERIC,
  blankToNull,
  digitsOnly,
  md5MemberCode,
  randomCode,
} from '../shared/codes.js';
import { GastroOrders, GastroReservations } from './gastro.tables.js';

export const GastroMessages = {
  restaurantNotFound: 'Restaurante no encontrado',
  nameRequired: 'Nombre requerido',
} as const;

export interface PlaceOrderInput {
  items?: unknown;
  totalPrice?: number | null;
  orderType?: string | null;
  mesaNumber?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  notes?: string | null;
  memberCode?: string | null;
}

export interface PlaceReservationInput {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  partySize?: number | null;
  date: string;
  time: string;
  notes?: string | null;
  memberCode?: string | null;
  items?: unknown;
}

export interface InvoiceInput {
  code: string;
  name?: string | null;
  taxId?: string | null;
  email?: string | null;
  address?: string | null;
  fullName?: string | null;
  phone?: string | null;
}

interface RecipeLine {
  itemId?: string;
  qty?: number | string;
}

interface MenuProduct {
  id?: string;
  recipe?: RecipeLine[];
}

const toNumber = (v: unknown, fallback: number) => {
  const n = Number(v);
  return v === null || v === undefined || v === '' || Number.isNaN(n)
    ? fallback
    : n;
};

/**
 * RPC públicas de gastro (las usan las plantillas gastro, medical y petcare).
 * Port literal de place_gastro_order, place_gastro_reservation,
 * get_gastro_menu_availability, get_gastro_member, get_order_status,
 * get_gastro_reservation_status, notify_gastro_payment, submit_gastro_invoice,
 * join_gastro_club y _upsert_gastro_client.
 */
@Injectable()
export class GastroPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly orders: GastroOrders,
    private readonly reservations: GastroReservations,
  ) {}

  /** place_gastro_order → { id, verification_code } */
  async placeOrder(restaurantId: string, input: PlaceOrderInput) {
    await this.assertRestaurant(restaurantId);
    const code = randomCode(ALPHANUMERIC, 5);
    const member = blankToNull(input.memberCode);
    const phone = blankToNull(input.customerPhone);
    const name = blankToNull(input.customerName);

    const order = await this.db.order.create({
      data: {
        restaurant_id: restaurantId,
        visitor_id: null,
        visitor_email: phone,
        items: (input.items ?? []) as Prisma.InputJsonValue,
        order_type: blankToNull(input.orderType) ?? 'mesa',
        mesa_number: blankToNull(input.mesaNumber),
        pickup_time: null,
        total_price: input.totalPrice ?? 0,
        payment_status: 'pendiente',
        status: 'pendiente',
        verification_code: code,
        customer_name: name,
        customer_phone: phone,
        delivery_address: blankToNull(input.deliveryAddress),
        notes: blankToNull(input.notes),
        member_code: member ? member.toUpperCase() : null,
      },
    });
    await this.orders.created(order);

    if (member) {
      await this.db.$executeRaw`
        UPDATE public.gastro_clients SET visits = visits + 1
        WHERE restaurant_id = ${restaurantId}::uuid AND upper(member_code) = upper(${member})`;
    } else if (phone || name) {
      await this.upsertClient(
        restaurantId,
        input.customerName,
        null,
        input.customerPhone,
        'pedido',
        true,
      );
    }
    return { id: order.id, verification_code: code };
  }

  /** place_gastro_reservation → { ok, id, confirmation_code, status } */
  async placeReservation(restaurantId: string, input: PlaceReservationInput) {
    await this.assertRestaurant(restaurantId);
    if (!blankToNull(input.name))
      throw new BadRequestException(GastroMessages.nameRequired);

    const profile = await this.db.profile.findUnique({
      where: { id: restaurantId },
      select: { reservationSettings: true },
    });
    const settings = (profile?.reservationSettings ?? {}) as {
      autoConfirm?: unknown;
    };
    const status =
      settings.autoConfirm === true || settings.autoConfirm === 'true'
        ? 'confirmada'
        : 'pendiente';
    const code = randomCode(ALPHANUMERIC, 5);
    const member = blankToNull(input.memberCode);

    const reservation = await this.db.gastroReservation.create({
      data: parseDateOnlyInputs({
        restaurant_id: restaurantId,
        customer_name: (input.name ?? '').trim(),
        customer_phone: blankToNull(input.phone),
        customer_email: blankToNull(input.email?.toLowerCase()),
        party_size: Math.max(1, input.partySize ?? 2),
        reservation_date: input.date,
        reservation_time: input.time.trim(),
        status,
        notes: blankToNull(input.notes),
        member_code: member ? member.toUpperCase() : null,
        confirmation_code: code,
        preorder_items: (input.items ?? Prisma.DbNull) as Prisma.InputJsonValue,
      }) as Prisma.GastroReservationUncheckedCreateInput,
    });
    await this.reservations.created(reservation);

    if (blankToNull(input.phone) || blankToNull(input.email)) {
      await this.upsertClient(
        restaurantId,
        input.name,
        input.email,
        input.phone,
        'reserva',
        false,
      );
    }
    return { ok: true, id: reservation.id, confirmation_code: code, status };
  }

  /** get_gastro_menu_availability: platos sin stock para su receta. */
  async menuAvailability(
    restaurantId: string,
  ): Promise<{ unavailable: string[] }> {
    try {
      const profile = await this.db.profile.findUnique({
        where: { id: restaurantId },
        select: { products: true },
      });
      const products = profile?.products;
      if (!Array.isArray(products)) return { unavailable: [] };

      const stock = new Map(
        (
          await this.db.gastroInventory.findMany({
            where: { restaurant_id: restaurantId },
            select: { id: true, stock_qty: true },
          })
        ).map((i) => [i.id, i.stock_qty.toNumber()]),
      );

      const unavailable: string[] = [];
      for (const product of products as MenuProduct[]) {
        if (!Array.isArray(product?.recipe) || product.recipe.length === 0)
          continue;
        const out = product.recipe.some((line) => {
          const need = toNumber(line?.qty, 0);
          if (!(need > 0) || !line?.itemId) return false;
          const have = stock.get(line.itemId);
          return have === undefined || have < need;
        });
        if (out) unavailable.push(product.id as string);
      }
      return { unavailable };
    } catch {
      return { unavailable: [] };
    }
  }

  /** get_gastro_member: por correo, teléfono (solo dígitos) o código de socio. */
  async member(restaurantId: string, identifier: string | null | undefined) {
    const q = (identifier ?? '').trim().toLowerCase();
    if (!q) return { found: false };
    const qPhone = digitsOnly(identifier);
    const code = (identifier ?? '').trim().toUpperCase();

    const [client] = await this.db.$queryRaw<
      Prisma.GastroClientGetPayload<object>[]
    >`
      SELECT * FROM public.gastro_clients
       WHERE restaurant_id = ${restaurantId}::uuid
         AND (lower(email) = ${q}
              OR (${qPhone} <> '' AND regexp_replace(coalesce(phone, ''), '\\D', '', 'g') = ${qPhone})
              OR upper(member_code) = ${code})
       ORDER BY is_vip DESC
       LIMIT 1`;
    if (!client?.member_code) return { found: false };

    const memberCode = client.member_code.toUpperCase();
    const phone = client.phone ? digitsOnly(client.phone) : null;
    const movements = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT verification_code AS code, status, total_price AS total, order_type, created_at
        FROM public.orders
       WHERE restaurant_id = ${restaurantId}::uuid
         AND (upper(member_code) = ${memberCode}
              OR (${phone}::text IS NOT NULL AND regexp_replace(coalesce(customer_phone, ''), '\\D', '', 'g') = ${phone}))
       ORDER BY created_at DESC
       LIMIT 8`;

    return {
      found: true,
      member_code: client.member_code,
      name: client.name,
      is_vip: client.is_vip,
      discount_percent: client.discount_percent,
      visits: client.visits,
      benefits: client.benefits,
      billing_name: client.billing_name,
      billing_full_name: client.billing_full_name,
      billing_tax_id: client.billing_tax_id,
      billing_phone: client.billing_phone,
      billing_email: client.billing_email,
      billing_address: client.billing_address,
      movements,
    };
  }

  /** get_order_status */
  async orderStatus(restaurantId: string, code: string | null | undefined) {
    const c = (code ?? '').trim();
    if (!c) return { found: false };
    const [order] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT status, order_type, mesa_number, total_price, items, estimated_minutes,
             created_at, verification_code, payment_status
        FROM public.orders
       WHERE restaurant_id = ${restaurantId}::uuid AND upper(verification_code) = upper(${c})
       ORDER BY created_at DESC LIMIT 1`;
    if (!order?.verification_code) return { found: false };
    return {
      found: true,
      status: order.status,
      order_type: order.order_type,
      mesa_number: order.mesa_number,
      total_price: order.total_price,
      items: order.items,
      estimated_minutes: order.estimated_minutes,
      created_at: order.created_at,
      payment_status: order.payment_status,
      code: order.verification_code,
    };
  }

  /** get_gastro_reservation_status */
  async reservationStatus(
    restaurantId: string,
    code: string | null | undefined,
  ) {
    const c = (code ?? '').trim();
    if (!c) return { found: false };
    const [r] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT status, reservation_date, reservation_time, party_size, customer_name,
             table_number, confirmation_code, payment_status, preorder_items
        FROM public.gastro_reservations
       WHERE restaurant_id = ${restaurantId}::uuid AND upper(confirmation_code) = upper(${c})
       ORDER BY created_at DESC LIMIT 1`;
    if (!r?.confirmation_code) return { found: false };
    return {
      found: true,
      status: r.status,
      reservation_date: r.reservation_date,
      reservation_time: r.reservation_time,
      party_size: r.party_size,
      customer_name: r.customer_name,
      table_number: r.table_number,
      payment_status: r.payment_status,
      preorder_items: r.preorder_items,
      code: r.confirmation_code,
    };
  }

  /** notify_gastro_payment: el cliente avisa que pagó (comprobante). */
  async notifyPayment(restaurantId: string, code: string) {
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      UPDATE public.orders SET payment_status = 'comprobante'
       WHERE restaurant_id = ${restaurantId}::uuid
         AND upper(verification_code) = upper(${code.trim()})
         AND COALESCE(payment_status, 'pendiente') <> 'pagado'
      RETURNING id`;
    await this.emitOrderUpdates(rows.map((r) => r.id));
    return { ok: rows.length > 0 };
  }

  /** submit_gastro_invoice: datos de factura del pedido y del socio. */
  async submitInvoice(restaurantId: string, input: InvoiceInput) {
    const billing = {
      billing_name: blankToNull(input.name),
      billing_full_name: blankToNull(input.fullName),
      billing_tax_id: blankToNull(input.taxId),
      billing_phone: blankToNull(input.phone),
      billing_email: blankToNull(input.email),
      billing_address: blankToNull(input.address),
    };
    const rows = await this.db.$queryRaw<
      { id: string; member_code: string | null }[]
    >`
      UPDATE public.orders
         SET needs_invoice = true,
             billing_name = ${billing.billing_name}, billing_full_name = ${billing.billing_full_name},
             billing_tax_id = ${billing.billing_tax_id}, billing_phone = ${billing.billing_phone},
             billing_email = ${billing.billing_email}, billing_address = ${billing.billing_address}
       WHERE restaurant_id = ${restaurantId}::uuid AND upper(verification_code) = upper(${input.code.trim()})
      RETURNING id, member_code`;
    if (rows.length === 0) return { ok: false };
    await this.emitOrderUpdates(rows.map((r) => r.id));

    // Con RETURNING INTO, plpgsql toma la primera fila devuelta.
    const member = blankToNull(rows[0].member_code);
    if (member) {
      await this.db.$executeRaw`
        UPDATE public.gastro_clients
           SET billing_name      = COALESCE(${billing.billing_name}, billing_name),
               billing_full_name = COALESCE(${billing.billing_full_name}, billing_full_name),
               billing_tax_id    = COALESCE(${billing.billing_tax_id}, billing_tax_id),
               billing_phone     = COALESCE(${billing.billing_phone}, billing_phone),
               billing_email     = COALESCE(${billing.billing_email}, billing_email),
               billing_address   = COALESCE(${billing.billing_address}, billing_address)
         WHERE restaurant_id = ${restaurantId}::uuid AND upper(member_code) = upper(${member})`;
    }
    return { ok: true };
  }

  /** join_gastro_club */
  async joinClub(
    restaurantId: string,
    name?: string | null,
    email?: string | null,
    phone?: string | null,
  ) {
    await this.assertRestaurant(restaurantId);
    const id = await this.upsertClient(
      restaurantId,
      name,
      email,
      phone,
      'club_secreto',
      false,
    );
    const c = await this.db.gastroClient.findUniqueOrThrow({ where: { id } });
    return {
      id,
      member_code: c.member_code,
      name: c.name,
      is_vip: c.is_vip,
      discount_percent: c.discount_percent,
    };
  }

  /** _upsert_gastro_client: busca por teléfono o correo; crea o completa y suma visita. */
  async upsertClient(
    restaurantId: string,
    rawName: string | null | undefined,
    rawEmail: string | null | undefined,
    rawPhone: string | null | undefined,
    source: string | null,
    addVisit: boolean,
  ): Promise<string> {
    const name = blankToNull(rawName);
    const email = blankToNull(rawEmail?.toLowerCase());
    const phone = blankToNull(rawPhone);

    const [existing] = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.gastro_clients
       WHERE restaurant_id = ${restaurantId}::uuid
         AND ((${phone}::text IS NOT NULL AND phone = ${phone})
              OR (${email}::text IS NOT NULL AND lower(email) = ${email}))
       LIMIT 1`;

    if (!existing) {
      const created = await this.db.gastroClient.create({
        data: {
          restaurant_id: restaurantId,
          name,
          email,
          phone,
          source: source ?? 'manual',
          visits: addVisit ? 1 : 0,
          member_code: md5MemberCode(),
        },
      });
      return created.id;
    }

    await this.db.$executeRaw`
      UPDATE public.gastro_clients
         SET name = COALESCE(name, ${name}),
             email = COALESCE(email, ${email}),
             phone = COALESCE(phone, ${phone}),
             member_code = COALESCE(member_code, ${md5MemberCode()}),
             visits = visits + ${addVisit ? 1 : 0}
       WHERE id = ${existing.id}::uuid`;
    return existing.id;
  }

  private async assertRestaurant(restaurantId: string) {
    if (!(await this.db.authUser.count({ where: { id: restaurantId } }))) {
      throw new BadRequestException(GastroMessages.restaurantNotFound);
    }
  }

  private async emitOrderUpdates(ids: string[]) {
    for (const id of ids) {
      const row = await this.db.order.findUnique({ where: { id } });
      if (row) await this.orders.emit('UPDATE', row);
    }
  }
}
