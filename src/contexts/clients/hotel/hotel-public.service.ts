import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import {
  BusinessProfileService,
  type BusinessSettings,
  settingText,
} from '../shared/business-profile.service.js';
import {
  asDate,
  clamp,
  clip,
  daysBetween,
  intSetting,
  localNow,
  validTimeZone,
} from '../shared/business-time.js';
import { blankToNull, uniqueCode } from '../shared/codes.js';
import { HotelInventory, round2 } from './hotel-inventory.js';
import { HotelBookings, HotelGuests } from './hotel.tables.js';
import { equalsIgnoreCase } from '../../../core/database/equals-ignore-case.js';

const LIVE = ['pendiente', 'confirmada', 'en_casa'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const D = (v: number | string | Prisma.Decimal) => new Prisma.Decimal(v);

export interface PlaceHotelBookingInput {
  roomId: string;
  checkIn?: string | null;
  checkOut?: string | null;
  adults?: number | null;
  children?: number | null;
  roomsCount?: number | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  services?: unknown;
  requests?: string | null;
  arrivalTime?: string | null;
  memberCode?: string | null;
  sourceCampaign?: string | null;
}

/** `LEAST(GREATEST(COALESCE(NULLIF(x,'')::numeric, 0), 0), 100)` */
function percentSetting(value: unknown): Prisma.Decimal {
  if (typeof value !== 'number' && (typeof value !== 'string' || value === ''))
    return D(0);
  const n = D(value);
  return Prisma.Decimal.min(Prisma.Decimal.max(n, 0), 100);
}

/** Port de las RPC públicas del hotel. */
@Injectable()
export class HotelPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly profiles: BusinessProfileService,
    private readonly bookings: HotelBookings,
    private readonly guests: HotelGuests,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async context(hotelId: string) {
    const [tier, settings] = await Promise.all([
      this.profiles.tier(hotelId),
      this.profiles.settings(hotelId, 'hotel_settings'),
    ]);
    const today = localNow(
      this.clock.now(),
      validTimeZone(settings.timezone),
    ).date;
    return { tier, settings, today };
  }

  private async inventory(
    hotelId: string,
    ultra: boolean,
    checkIn: string,
    checkOut: string,
    roomId?: string,
  ) {
    const overlaps = {
      date_from: { lt: asDate(checkOut) },
      date_to: { gte: asDate(checkIn) },
    };
    const [rates, blocks, live] = await Promise.all([
      ultra
        ? this.db.hotelRate.findMany({
            where: { hotel_profile_id: hotelId, is_active: true, ...overlaps },
          })
        : [],
      ultra
        ? this.db.hotelBlock.findMany({
            where: { hotel_profile_id: hotelId, ...overlaps },
          })
        : [],
      this.db.hotelBooking.findMany({
        where: {
          ...(roomId ? { room_id: roomId } : { hotel_profile_id: hotelId }),
          status: { in: LIVE },
          check_in: { lt: asDate(checkOut) },
          check_out: { gt: asDate(checkIn) },
        },
        select: {
          room_id: true,
          check_in: true,
          check_out: true,
          rooms_count: true,
        },
      }),
    ]);
    return new HotelInventory(ultra, rates, blocks, live);
  }

  /** Validación de fechas común a disponibilidad y reserva. */
  private dateError(
    checkIn: string | null | undefined,
    checkOut: string | null | undefined,
    today: string,
  ) {
    if (!checkIn || !checkOut || checkOut <= checkIn) return 'bad_dates';
    if (checkIn < today) return 'past_date';
    if (daysBetween(checkOut, checkIn) > 60) return 'too_long';
    return null;
  }

  /** get_hotel_availability */
  async availability(
    hotelId: string,
    checkIn?: string | null,
    checkOut?: string | null,
  ) {
    if (!(await this.db.authUser.count({ where: { id: hotelId } })))
      return { ok: false, error: 'hotel_not_found' };
    const { tier, settings, today } = await this.context(hotelId);
    if (settingText(settings.bookingEnabled) === 'false')
      return { ok: false, error: 'booking_unavailable' };
    const error = this.dateError(checkIn, checkOut, today);
    if (error || !checkIn || !checkOut) return { ok: false, error };
    const nights = daysBetween(checkOut, checkIn);

    const rooms = await this.db.hotelRoom.findMany({
      where: { hotel_profile_id: hotelId, is_available: true },
      orderBy: [{ sort_order: 'asc' }, { base_price: 'asc' }],
    });
    const inv = await this.inventory(
      hotelId,
      tier === 'ultra',
      checkIn,
      checkOut,
    );
    return {
      ok: true,
      nights,
      rooms: rooms.map((r) => {
        const sub = inv.quote(r, checkIn, checkOut);
        return {
          room_id: r.id,
          units: r.units,
          units_free: inv.unitsFree(r, checkIn, checkOut),
          nights,
          subtotal: sub.toNumber(),
          nightly_avg: round2(sub.dividedBy(nights)).toNumber(),
          min_nights: r.min_nights,
          max_adults: r.max_adults,
          max_children: r.max_children,
        };
      }),
    };
  }

  /** place_hotel_booking */
  async place(hotelId: string, input: PlaceHotelBookingInput) {
    if (!(await this.db.authUser.count({ where: { id: hotelId } })))
      return { ok: false, error: 'hotel_not_found' };
    const { tier, settings, today } = await this.context(hotelId);
    if (settingText(settings.bookingEnabled) === 'false')
      return { ok: false, error: 'booking_unavailable' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    const codeIn = blankToNull(input.memberCode)?.toUpperCase() ?? null;
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };

    const room = await this.db.hotelRoom.findFirst({
      where: {
        id: input.roomId,
        hotel_profile_id: hotelId,
        is_available: true,
      },
    });
    if (!room) return { ok: false, error: 'room_unavailable' };
    const { checkIn, checkOut } = input;
    const error = this.dateError(checkIn, checkOut, today);
    if (error || !checkIn || !checkOut) return { ok: false, error };
    const nights = daysBetween(checkOut, checkIn);
    if (nights < room.min_nights)
      return { ok: false, error: 'min_nights', min_nights: room.min_nights };

    const rooms = Math.max(input.roomsCount ?? 1, 1);
    const adults = Math.max(input.adults ?? 1, 1);
    const children = Math.max(input.children ?? 0, 0);
    if (rooms > room.units) return { ok: false, error: 'no_availability' };
    if (
      adults > room.max_adults * rooms ||
      children > room.max_children * rooms
    ) {
      return { ok: false, error: 'capacity_exceeded' };
    }
    const guests = adults + children;

    let discountPct = D(0);
    if (codeIn) {
      if (tier === 'conecta') return { ok: false, error: 'member_not_found' };
      const [guest] = await this.db.$queryRaw<
        { discount_percent: Prisma.Decimal }[]
      >`
        SELECT discount_percent FROM public.hotel_guests
         WHERE hotel_profile_id = ${hotelId}::uuid AND upper(member_code) = ${codeIn} LIMIT 1`;
      if (!guest) return { ok: false, error: 'member_not_found' };
      discountPct = Prisma.Decimal.min(
        Prisma.Decimal.max(D(guest.discount_percent), 0),
        100,
      );
    }

    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${room.id}, 1))`;
      const inv = await this.inventory(
        hotelId,
        tier === 'ultra',
        checkIn,
        checkOut,
        room.id,
      );
      if (inv.unitsFree(room, checkIn, checkOut) < rooms)
        return { ok: false, error: 'no_availability' };

      const roomsSubtotal = inv.quote(room, checkIn, checkOut).times(rooms);
      const discountAmount = round2(
        roomsSubtotal.times(discountPct).dividedBy(100),
      );
      const lines =
        tier === 'conecta'
          ? []
          : await this.serviceLines(
              tx,
              hotelId,
              input.services,
              nights,
              guests,
            );
      const servicesTotal = lines.reduce((s, l) => s.plus(l.total), D(0));
      const base = roomsSubtotal.minus(discountAmount).plus(servicesTotal);
      const taxPct = percentSetting(settings.taxPercent);
      const taxAmount = round2(base.times(taxPct).dividedBy(100));
      const total = base.plus(taxAmount);
      const deposit = round2(
        total.times(percentSetting(settings.depositPercent)).dividedBy(100),
      );

      const member =
        codeIn ??
        (await this.upsertGuest(tx, hotelId, name, email, phone, 'reserva'));
      const code = await uniqueCode(
        async (c) =>
          (await tx.hotelBooking.count({
            where: { hotel_profile_id: hotelId, confirmation_code: c },
          })) > 0,
        6,
      );
      const row = await tx.hotelBooking.create({
        data: {
          hotel_profile_id: hotelId,
          room_id: room.id,
          room_name: room.name,
          confirmation_code: code,
          guest_name: name.slice(0, 120),
          guest_phone: clip(phone, 40),
          guest_email: clip(email, 160),
          adults,
          children,
          check_in: asDate(checkIn),
          check_out: asDate(checkOut),
          nights,
          rooms_count: rooms,
          nightly_avg: round2(roomsSubtotal.dividedBy(nights).dividedBy(rooms)),
          rooms_subtotal: roomsSubtotal,
          discount_percent: discountPct,
          discount_amount: discountAmount,
          services: lines.map((l) => ({
            ...l,
            unit_price: l.unit_price.toNumber(),
            total: l.total.toNumber(),
          })),
          services_total: servicesTotal,
          tax_percent: taxPct,
          tax_amount: taxAmount,
          total,
          deposit_required: deposit,
          special_requests: clip(blankToNull(input.requests), 1000),
          arrival_time: clip(blankToNull(input.arrivalTime), 20),
          member_code: member,
          source_campaign: clip(blankToNull(input.sourceCampaign), 80),
        },
      });
      await this.bookings.created(row);
      return {
        ok: true,
        id: row.id,
        confirmation_code: code,
        room_name: room.name,
        check_in: checkIn,
        check_out: checkOut,
        nights,
        rooms_count: rooms,
        discount_amount: discountAmount.toNumber(),
        services_total: servicesTotal.toNumber(),
        tax_amount: taxAmount.toNumber(),
        total: total.toNumber(),
        deposit_required: deposit.toNumber(),
        member_code: tier === 'conecta' ? null : member,
      };
    });
  }

  /** Líneas de servicios extra según su modo de cobro. */
  private async serviceLines(
    tx: Prisma.TransactionClient,
    hotelId: string,
    raw: unknown,
    nights: number,
    guests: number,
  ) {
    if (!Array.isArray(raw)) return [];
    const lines: {
      id: string;
      name: string;
      qty: number;
      mode: string;
      unit_price: Prisma.Decimal;
      total: Prisma.Decimal;
    }[] = [];
    for (const item of raw as Record<string, unknown>[]) {
      const id = typeof item?.id === 'string' ? item.id : '';
      if (!UUID.test(id)) continue;
      const svc = await tx.hotelService.findFirst({
        where: { id, hotel_profile_id: hotelId, is_available: true },
      });
      if (!svc) continue;
      const qty = clamp(intSetting(item.qty, 1), 1, 20);
      const mult =
        svc.price_mode === 'por_reserva'
          ? qty
          : svc.price_mode === 'por_noche'
            ? qty * nights
            : svc.price_mode === 'por_persona'
              ? guests
              : guests * nights;
      lines.push({
        id: svc.id,
        name: svc.name,
        qty,
        mode: svc.price_mode,
        unit_price: svc.price,
        total: round2(svc.price.times(mult)),
      });
    }
    return lines;
  }

  /** _hotel_upsert_guest → código H-XXXX (o el existente). */
  private async upsertGuest(
    tx: Prisma.TransactionClient | ClientsPrismaService,
    hotelId: string,
    name: string | null,
    email: string | null,
    phone: string | null,
    source: string,
  ): Promise<string | null> {
    const [found] = await tx.$queryRaw<
      { id: string; member_code: string | null }[]
    >`
      SELECT id, member_code FROM public.hotel_guests
       WHERE hotel_profile_id = ${hotelId}::uuid
         AND ((${phone}::text IS NOT NULL AND phone = ${phone}) OR (${email}::text IS NOT NULL AND lower(email) = ${email}))
       ORDER BY created_at LIMIT 1`;
    if (!found) {
      const code = await uniqueCode(
        async (c) =>
          (await tx.hotelGuest.count({
            where: { hotel_profile_id: hotelId, member_code: c },
          })) > 0,
        4,
        'H-',
      );
      const guest = await tx.hotelGuest.create({
        data: {
          hotel_profile_id: hotelId,
          name,
          email,
          phone,
          member_code: code,
          source,
        },
      });
      await this.guests.created(guest);
      return code;
    }
    const old = await tx.hotelGuest.findUniqueOrThrow({
      where: { id: found.id },
    });
    const updated = await tx.hotelGuest.update({
      where: { id: found.id },
      data: {
        name: old.name ?? name,
        email: old.email ?? email,
        phone: old.phone ?? phone,
      },
    });
    await this.guests.emit('UPDATE', updated, old);
    return found.member_code;
  }

  /** get_hotel_booking_status */
  async bookingStatus(hotelId: string, code: string | null | undefined) {
    const settings: BusinessSettings = await this.profiles.settings(
      hotelId,
      'hotel_settings',
    );
    const b = await this.findBooking(hotelId, code);
    if (!b) return { found: false };
    const str = (v: unknown) =>
      v === undefined || v === null
        ? null
        : typeof v === 'string'
          ? v
          : JSON.stringify(v);
    return {
      found: true,
      code: b.confirmation_code,
      status: b.status,
      payment_status: b.payment_status,
      room_name: b.room_name,
      guest_name: b.guest_name,
      check_in: formatDateOnly(b.check_in),
      check_out: formatDateOnly(b.check_out),
      nights: b.nights,
      rooms_count: b.rooms_count,
      adults: b.adults,
      children: b.children,
      services: b.services,
      total: b.total.toNumber(),
      deposit_required: b.deposit_required.toNumber(),
      admin_note: b.admin_note,
      arrival_time: b.arrival_time,
      check_in_time: str(settings.checkInTime),
      check_out_time: str(settings.checkOutTime),
    };
  }

  /** cancel_hotel_booking */
  async cancel(hotelId: string, code: string | null | undefined) {
    const b = await this.findBooking(hotelId, code);
    if (!b) return { ok: false, error: 'not_found' };
    if (b.status !== 'pendiente' && b.status !== 'confirmada')
      return { ok: false, error: 'not_cancellable' };
    const { settings, today } = await this.context(hotelId);
    const days = clamp(intSetting(settings.cancelDaysBefore, 1), 0, 60);
    if (daysBetween(formatDateOnly(b.check_in), today) < days)
      return { ok: false, error: 'too_late', days };
    const updated = await this.db.hotelBooking.update({
      where: { id: b.id },
      data: { status: 'cancelada' },
    });
    await this.bookings.emit('UPDATE', updated, b);
    return { ok: true };
  }

  /** get_hotel_member */
  async member(hotelId: string, identifier: string | null | undefined) {
    const id = blankToNull(identifier);
    if (!id || (await this.profiles.tier(hotelId)) === 'conecta')
      return { found: false };
    const [g] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT member_code, name, is_vip, discount_percent, benefits, stays_count, nights_total, phone, email
        FROM public.hotel_guests
       WHERE hotel_profile_id = ${hotelId}::uuid
         AND (upper(member_code) = upper(${id}) OR lower(email) = lower(${id}) OR phone = ${id})
       ORDER BY created_at LIMIT 1`;
    return g ? { found: true, ...g } : { found: false };
  }

  /** join_hotel_club */
  async joinClub(
    hotelId: string,
    name?: string | null,
    email?: string | null,
    phone?: string | null,
  ) {
    if (!(await this.db.authUser.count({ where: { id: hotelId } })))
      return { ok: false, error: 'hotel_not_found' };
    if ((await this.profiles.tier(hotelId)) === 'conecta')
      return { ok: false, error: 'club_unavailable' };
    const n = blankToNull(name);
    const e = blankToNull(email?.toLowerCase());
    const p = blankToNull(phone);
    if (!n) return { ok: false, error: 'name_required' };
    if (!e && !p) return { ok: false, error: 'contact_required' };
    const code = await this.upsertGuest(this.db, hotelId, n, e, p, 'club');
    const g = code
      ? await this.db.hotelGuest.findFirst({
          where: { hotel_profile_id: hotelId, member_code: code },
        })
      : null;
    return {
      ok: true,
      member_code: g?.member_code ?? null,
      name: g?.name ?? null,
      is_vip: g?.is_vip ?? null,
      discount_percent: g ? g.discount_percent.toNumber() : null,
      benefits: g?.benefits ?? null,
    };
  }

  private findBooking(hotelId: string, code: string | null | undefined) {
    return this.db.hotelBooking.findFirst({
      where: {
        hotel_profile_id: hotelId,
        confirmation_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
  }
}
