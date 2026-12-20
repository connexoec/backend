import { Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { blankToNull, randomCode, UNAMBIGUOUS } from '../shared/codes.js';
import { BarberReservations } from './barber.tables.js';

export interface PlaceBarberReservationInput {
  staffId?: string | null;
  service?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  date?: string | null;
  time?: string | null;
  notes?: string | null;
  memberCode?: string | null;
}

const ACTIVE = ['pendiente', 'confirmada'];
const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Port de las RPC públicas de barbería. */
@Injectable()
export class BarberPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly reservations: BarberReservations,
  ) {}

  /** get_barber_member: por código (mayúsculas), correo o teléfono exacto. */
  async member(barberId: string, identifier: string | null | undefined) {
    const q = (identifier ?? '').trim();
    const [c] = await this.db.$queryRaw<
      {
        member_code: string | null;
        name: string | null;
        is_vip: boolean;
        discount_percent: number;
        visits: number;
        benefits: string | null;
        stamps: number | null;
      }[]
    >`
      SELECT member_code, name, is_vip, discount_percent, visits, benefits, stamps
        FROM public.barber_clients
       WHERE barber_id = ${barberId}::uuid
         AND (member_code = upper(${q}) OR lower(email) = lower(${q}) OR phone = ${q})
       ORDER BY created_at LIMIT 1`;
    if (!c) return { found: false };
    return {
      found: true,
      member_code: c.member_code,
      name: c.name,
      is_vip: c.is_vip,
      discount_percent: c.discount_percent,
      visits: c.visits,
      benefits: c.benefits,
      stamps: c.stamps ?? 0,
    };
  }

  /** join_barber_club: si ya es socio suma una visita; si no, código B-XXXX. */
  async joinClub(
    barberId: string,
    name?: string | null,
    email?: string | null,
    phone?: string | null,
  ) {
    const n = blankToNull(name);
    const p = blankToNull(phone);
    const e = (email ?? '').trim().toLowerCase();
    const [existing] = await this.db.$queryRaw<
      {
        id: string;
        member_code: string | null;
        is_vip: boolean;
        discount_percent: number;
        visits: number;
        name: string | null;
        phone: string | null;
      }[]
    >`
      SELECT id, member_code, is_vip, discount_percent, visits, name, phone FROM public.barber_clients
       WHERE barber_id = ${barberId}::uuid AND lower(email) = ${e} LIMIT 1`;

    if (existing) {
      await this.db.barberClient.update({
        where: { id: existing.id },
        data: {
          visits: { increment: 1 },
          name: n ?? existing.name,
          phone: p ?? existing.phone,
        },
      });
      return {
        member_code: existing.member_code,
        is_vip: existing.is_vip,
        discount_percent: existing.discount_percent,
        visits: existing.visits + 1,
        name: n ?? existing.name,
        already_member: true,
      };
    }

    let code: string;
    do {
      code = 'B-' + randomCode(UNAMBIGUOUS, 4);
    } while (
      await this.db.barberClient.count({
        where: { barber_id: barberId, member_code: code },
      })
    );

    await this.db.barberClient.create({
      data: {
        barber_id: barberId,
        name: n,
        email: e,
        phone: p,
        source: 'club_barber',
        member_code: code,
      },
    });
    return {
      member_code: code,
      is_vip: false,
      discount_percent: 0,
      visits: 1,
      name: n,
      already_member: false,
    };
  }

  /** get_barber_staff_availability → { taken: [horas] } */
  async staffAvailability(barberId: string, staffId: string, date: string) {
    const rows = await this.db.barberReservation.findMany({
      where: {
        barber_id: barberId,
        staff_id: staffId,
        reservation_date: asDate(date),
        status: { in: ACTIVE },
      },
      select: { reservation_time: true },
    });
    return { taken: rows.map((r) => r.reservation_time) };
  }

  /** place_barber_reservation */
  async placeReservation(barberId: string, input: PlaceBarberReservationInput) {
    const name = (input.name ?? '').trim();
    const time = (input.time ?? '').trim();
    if (!name) return { ok: false, error: 'name_required' };
    if (!input.date || !time) return { ok: false, error: 'datetime_required' };

    let staffName: string | null = null;
    if (input.staffId) {
      const staff = await this.db.barberStaff.findFirst({
        where: { id: input.staffId, barber_id: barberId, is_active: true },
      });
      if (!staff) return { ok: false, error: 'staff_unavailable' };
      staffName = staff.name;
      const taken = await this.db.barberReservation.count({
        where: {
          barber_id: barberId,
          staff_id: input.staffId,
          reservation_date: asDate(input.date),
          reservation_time: time,
          status: { in: ACTIVE },
        },
      });
      if (taken) return { ok: false, error: 'slot_taken' };
    }

    let code: string;
    do {
      code = randomCode(UNAMBIGUOUS, 6);
    } while (
      await this.db.barberReservation.count({
        where: { barber_id: barberId, confirmation_code: code },
      })
    );

    const row = await this.db.barberReservation.create({
      data: {
        barber_id: barberId,
        staff_id: input.staffId ?? null,
        staff_name: staffName,
        service_name: blankToNull(input.service),
        customer_name: name,
        customer_phone: blankToNull(input.phone),
        customer_email: blankToNull(input.email),
        reservation_date: asDate(input.date),
        reservation_time: time,
        confirmation_code: code,
        member_code: blankToNull(input.memberCode),
        notes: blankToNull(input.notes),
      },
    });
    await this.reservations.created(row);
    return {
      ok: true,
      confirmation_code: code,
      staff_name: staffName,
      reservation_date: input.date,
      reservation_time: time,
    };
  }

  /** get_barber_reservation_status */
  async reservationStatus(barberId: string, code: string | null | undefined) {
    const r = await this.db.barberReservation.findFirst({
      where: {
        barber_id: barberId,
        confirmation_code: (code ?? '').trim().toUpperCase(),
      },
    });
    if (!r) return { found: false };
    return {
      found: true,
      status: r.status,
      staff_name: r.staff_name,
      service_name: r.service_name,
      reservation_date: formatDateOnly(r.reservation_date),
      reservation_time: r.reservation_time,
      customer_name: r.customer_name,
    };
  }
}
