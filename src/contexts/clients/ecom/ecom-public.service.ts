import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { blankToNull, randomCode, UNAMBIGUOUS } from '../shared/codes.js';
import { EcomAppointments, EcomOrders } from './ecom.tables.js';

export const EcomMessages = {
  sellerRequired: 'seller_id es requerido',
  sellerNotFound: 'Vendedor no encontrado',
  contactRequired: 'Debes proporcionar email o teléfono',
} as const;

export interface PlaceEcomOrderInput {
  customerName?: string | null;
  customerPhone?: string | null;
  items?: unknown;
  totalPrice?: number | null;
  city?: string | null;
  notes?: string | null;
  customerEmail?: string | null;
  channel?: string | null;
  memberCode?: string | null;
  orderType?: string | null;
  deliveryAddress?: string | null;
}

export interface PlaceAppointmentInput {
  staffId?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  date?: string | null;
  time?: string | null;
  items?: unknown;
  notes?: string | null;
  memberCode?: string | null;
  form?: unknown;
}

interface WorkingDay {
  day?: number | string;
  isOpen?: boolean | string;
  openTime?: string;
  closeTime?: string;
}

/** `'E-' || UPPER(SUBSTRING(MD5(...), 1, 4))` */
const ecomMemberCode = () =>
  'E-' +
  createHash('md5')
    .update(randomUUID())
    .digest('hex')
    .slice(0, 4)
    .toUpperCase();

/** Código público del pedido: los 6 últimos caracteres del id, en mayúsculas. */
export const orderCode = (id: string) => id.slice(-6).toUpperCase();

/** Port de las RPC públicas de ecom (tienda y citas). */
@Injectable()
export class EcomPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly orders: EcomOrders,
    private readonly appointments: EcomAppointments,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** place_ecom_order (versión completa: socio, tipo de pedido y dirección) → id */
  async placeOrder(
    sellerId: string,
    input: PlaceEcomOrderInput,
  ): Promise<string> {
    if (!(await this.db.authUser.count({ where: { id: sellerId } }))) {
      throw new BadRequestException(EcomMessages.sellerNotFound);
    }
    const order = await this.db.ecomOrder.create({
      data: {
        seller_id: sellerId,
        customer_name: blankToNull(input.customerName),
        customer_phone: blankToNull(input.customerPhone),
        customer_email: blankToNull(input.customerEmail),
        items: (input.items ?? []) as Prisma.InputJsonValue,
        total_price: input.totalPrice ?? 0,
        city: blankToNull(input.city),
        notes: blankToNull(input.notes),
        channel: blankToNull(input.channel) ?? 'manual',
        status: 'pendiente',
        member_code: blankToNull(input.memberCode),
        order_type: blankToNull(input.orderType) ?? 'domicilio',
        delivery_address: blankToNull(input.deliveryAddress),
      },
    });
    await this.orders.created(order);

    const email = blankToNull(input.customerEmail);
    const phone = blankToNull(input.customerPhone);
    if (email || phone) {
      const client =
        (email &&
          (await this.db.ecomClient.findFirst({
            where: { seller_id: sellerId, email },
          }))) ||
        (phone &&
          (await this.db.ecomClient.findFirst({
            where: { seller_id: sellerId, phone },
          }))) ||
        null;
      const name = blankToNull(input.customerName);
      if (client) {
        await this.db.ecomClient.update({
          where: { id: client.id },
          data: { visits: { increment: 1 }, ...(name && { name }) },
        });
      } else {
        await this.db.ecomClient.create({
          data: {
            seller_id: sellerId,
            name,
            email,
            phone,
            source: 'pedido',
            member_code: await this.uniqueEcomCode(),
            visits: 1,
          },
        });
      }
    }
    return order.id;
  }

  /** get_ecom_order_status (código = 6 últimos caracteres del id) */
  async orderStatus(sellerId: string, code: string | null | undefined) {
    const c = (code ?? '').trim().toUpperCase();
    const [o] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT id, status, items, total_price, customer_name, estimated_minutes, created_at,
             order_type, delivery_fee
        FROM public.ecom_orders
       WHERE seller_id = ${sellerId}::uuid AND UPPER(RIGHT(id::text, 6)) = ${c}
       ORDER BY created_at DESC LIMIT 1`;
    if (!o) return { found: false };
    return {
      found: true,
      code: orderCode(String(o.id)),
      status: o.status,
      items: o.items,
      total_price: o.total_price,
      customer_name: o.customer_name,
      estimated_minutes: o.estimated_minutes,
      created_at: o.created_at,
      order_type: o.order_type,
      delivery_fee: o.delivery_fee,
    };
  }

  /** notify_ecom_payment (sin respuesta, como la función SQL `void`). */
  async notifyPayment(sellerId: string, code: string, status = 'comprobante') {
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      UPDATE public.ecom_orders SET payment_status = ${status}
       WHERE seller_id = ${sellerId}::uuid AND upper(right(id::text, 6)) = upper(${code})
      RETURNING id`;
    for (const { id } of rows) {
      const row = await this.db.ecomOrder.findUnique({ where: { id } });
      if (row) await this.orders.emit('UPDATE', row);
    }
  }

  /** get_ecom_member: por código, correo o teléfono exactos → fila o null. */
  async member(sellerId: string, query: string | null | undefined) {
    const q = (query ?? '').trim();
    const c = await this.db.ecomClient.findFirst({
      where: {
        seller_id: sellerId,
        OR: [{ member_code: q }, { email: q }, { phone: q }],
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        is_vip: true,
        discount_percent: true,
        benefits: true,
        visits: true,
        member_code: true,
        source: true,
      },
    });
    // RETURNS TABLE: PostgREST devolvía una lista con 0 o 1 filas.
    return c ? [c] : [];
  }

  /** join_ecom_club → código de socio */
  async joinClub(
    sellerId: string,
    name?: string | null,
    email?: string | null,
    phone?: string | null,
  ) {
    const e = blankToNull(email);
    const p = blankToNull(phone);
    if (!e && !p) throw new BadRequestException(EcomMessages.contactRequired);

    const existing =
      (e &&
        (await this.db.ecomClient.findFirst({
          where: { seller_id: sellerId, email: e },
        }))) ||
      (p &&
        (await this.db.ecomClient.findFirst({
          where: { seller_id: sellerId, phone: p },
        }))) ||
      null;
    const n = blankToNull(name);
    if (existing) {
      if (n)
        await this.db.ecomClient.update({
          where: { id: existing.id },
          data: { name: n },
        });
      return existing.member_code;
    }
    const code = await this.uniqueEcomCode();
    await this.db.ecomClient.create({
      data: {
        seller_id: sellerId,
        name: n,
        email: e,
        phone: p,
        source: 'club_ecom',
        member_code: code,
      },
    });
    return code;
  }

  /** get_ecom_staff_availability → { taken: [horas] } */
  async staffAvailability(sellerId: string, staffId: string, date: string) {
    const rows = await this.db.ecomAppointment.findMany({
      where: {
        seller_id: sellerId,
        staff_id: staffId,
        appointment_date: new Date(`${date}T00:00:00.000Z`),
        status: { in: ['pendiente', 'confirmada'] },
      },
      select: { appointment_time: true },
    });
    return { taken: rows.map((r) => r.appointment_time) };
  }

  /** place_ecom_appointment: valida horario del profesional y cupo. */
  async placeAppointment(sellerId: string, input: PlaceAppointmentInput) {
    const name = (input.name ?? '').trim();
    const time = (input.time ?? '').trim();
    if (!name) return { ok: false, error: 'name_required' };
    if (!input.date || !time) return { ok: false, error: 'datetime_required' };
    if (input.date < this.todayIso()) return { ok: false, error: 'past_date' };
    if (!input.staffId) return { ok: false, error: 'staff_required' };

    const staff = await this.db.ecomStaff.findFirst({
      where: { id: input.staffId, seller_id: sellerId, is_active: true },
    });
    if (!staff) return { ok: false, error: 'staff_unavailable' };

    const dow = new Date(`${input.date}T00:00:00.000Z`).getUTCDay();
    const hours = Array.isArray(staff.working_hours)
      ? (staff.working_hours as WorkingDay[])
      : [];
    const day = hours.find((d) => Number(d?.day) === dow);
    if (!day || !(day.isOpen === true || day.isOpen === 'true'))
      return { ok: false, error: 'staff_closed' };
    if (
      time < (day.openTime ?? '00:00') ||
      time >= (day.closeTime ?? '23:59')
    ) {
      return { ok: false, error: 'outside_hours' };
    }

    const date = new Date(`${input.date}T00:00:00.000Z`);
    const taken = await this.db.ecomAppointment.count({
      where: {
        seller_id: sellerId,
        staff_id: input.staffId,
        appointment_date: date,
        appointment_time: time,
        status: { in: ['pendiente', 'confirmada'] },
      },
    });
    if (taken) return { ok: false, error: 'slot_taken' };

    for (let attempt = 1; attempt <= 8; attempt++) {
      const code = randomCode(UNAMBIGUOUS, 6);
      const exists = await this.db.ecomAppointment.count({
        where: { seller_id: sellerId, confirmation_code: code },
      });
      if (exists && attempt < 8) continue;
      try {
        const row = await this.db.ecomAppointment.create({
          data: {
            seller_id: sellerId,
            staff_id: input.staffId,
            staff_name: staff.name,
            items: (input.items ?? []) as Prisma.InputJsonValue,
            form_data: (input.form ?? []) as Prisma.InputJsonValue,
            customer_name: name,
            customer_phone: blankToNull(input.phone),
            customer_email: blankToNull(input.email),
            appointment_date: date,
            appointment_time: time,
            confirmation_code: code,
            member_code: blankToNull(input.memberCode),
            notes: blankToNull(input.notes),
          },
        });
        await this.appointments.created(row);
        return {
          ok: true,
          confirmation_code: code,
          staff_name: staff.name,
          appointment_date: input.date,
          appointment_time: time,
        };
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        )
          throw error;
        if (
          JSON.stringify(error.meta ?? {}).includes('staff_id') ||
          error.message.includes('no_overlap')
        ) {
          return { ok: false, error: 'slot_taken' };
        }
        if (attempt >= 8) return { ok: false, error: 'code_collision' };
      }
    }
    return { ok: false, error: 'code_collision' };
  }

  /** get_ecom_appointment_status */
  async appointmentStatus(sellerId: string, code: string | null | undefined) {
    const a = await this.db.ecomAppointment.findFirst({
      where: {
        seller_id: sellerId,
        confirmation_code: (code ?? '').trim().toUpperCase(),
      },
    });
    if (!a) return { found: false };
    return {
      found: true,
      status: a.status,
      staff_name: a.staff_name,
      items: a.items,
      appointment_date: formatDateOnly(a.appointment_date),
      appointment_time: a.appointment_time,
      customer_name: a.customer_name,
      notes: a.notes,
      form_data: a.form_data,
    };
  }

  /** CURRENT_DATE de la base (UTC en Supabase). */
  private todayIso() {
    return this.clock.now().toISOString().slice(0, 10);
  }

  private async uniqueEcomCode(): Promise<string> {
    for (;;) {
      const code = ecomMemberCode();
      if (!(await this.db.ecomClient.count({ where: { member_code: code } })))
        return code;
    }
  }
}
