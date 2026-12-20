import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type HotelBlock,
  type HotelBooking,
  type HotelGuest,
  type HotelRate,
  type HotelRoom,
  type HotelService,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

const OWNER = 'hotel_profile_id';

/** Habitaciones. Lectura pública de las disponibles (hotel_rooms_public_read). */
@Injectable()
export class HotelRooms extends OwnedCrud<HotelRoom> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.hotelRoom, events, {
      table: 'hotel_rooms',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.HotelRoomScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { base_price: 'asc' }],
    });
  }

  listAvailable(hotelId: string) {
    return this.list(hotelId, { is_available: true });
  }
}

/** Servicios extra. Lectura pública de los disponibles. */
@Injectable()
export class HotelServices extends OwnedCrud<HotelService> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.hotelService, events, {
      table: 'hotel_services',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.HotelServiceScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }],
    });
  }

  listAvailable(hotelId: string) {
    return this.list(hotelId, { is_available: true });
  }
}

@Injectable()
export class HotelRates extends OwnedCrud<HotelRate> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.hotelRate, events, {
      table: 'hotel_rates',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.HotelRateScalarFieldEnum),
      orderBy: [{ date_from: 'asc' }],
    });
  }
}

@Injectable()
export class HotelBlocks extends OwnedCrud<HotelBlock> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.hotelBlock, events, {
      table: 'hotel_blocks',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.HotelBlockScalarFieldEnum),
      orderBy: [{ date_from: 'asc' }],
    });
  }
}

@Injectable()
export class HotelGuests extends OwnedCrud<HotelGuest> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.hotelGuest, events, {
      table: 'hotel_guests',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.HotelGuestScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }
}

/**
 * Reservas. Replica dos triggers: tg_notify_hotel_bookings (AFTER INSERT) y
 * tg_hotel_booking_stats (BEFORE INSERT OR UPDATE: al pasar a 'completada'
 * suma la estadía al huésped una sola vez).
 */
@Injectable()
export class HotelBookings extends OwnedCrud<HotelBooking> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.hotelBooking, events, {
      table: 'hotel_bookings',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.HotelBookingScalarFieldEnum),
      orderBy: [{ check_in: 'asc' }],
    });
  }

  override async create(ownerId: string, data: Record<string, unknown>) {
    const row = await super.create(ownerId, data);
    return this.countStay(row, null);
  }

  protected override afterUpdate(row: HotelBooking, old: HotelBooking) {
    return this.countStay(row, old);
  }

  /** tg_hotel_booking_stats */
  async countStay(
    row: HotelBooking,
    old: HotelBooking | null,
  ): Promise<HotelBooking> {
    if (row.status !== 'completada' || row.stay_counted) return row;
    if (old !== null && old.status === row.status) return row;
    await this.db.$executeRaw`
      UPDATE public.hotel_guests
         SET stays_count = stays_count + 1, nights_total = nights_total + ${row.nights},
             total_spent = total_spent + ${row.total}
       WHERE hotel_profile_id = ${row.hotel_profile_id}::uuid
         AND ((${row.member_code}::text IS NOT NULL AND member_code = ${row.member_code})
           OR (${row.member_code}::text IS NULL
               AND ((${row.guest_phone}::text IS NOT NULL AND phone = ${row.guest_phone})
                 OR (${row.guest_email}::text IS NOT NULL AND lower(email) = lower(${row.guest_email})))))`;
    return this.db.hotelBooking.update({
      where: { id: row.id },
      data: { stay_counted: true },
    });
  }

  /** tg_notify_hotel_bookings: "Ana · Suite · 24/12 → 27/12" */
  protected override async afterCreate(row: HotelBooking) {
    const ddmm = (d: Date) => {
      const [, m, day] = formatDateOnly(d).split('-');
      return `${day}/${m}`;
    };
    await this.notifications.notifyOwner(row.hotel_profile_id, {
      type: 'reservation',
      title: 'Nueva reserva de hotel 🏨',
      body: `${row.guest_name} · ${row.room_name ?? 'Habitación'} · ${ddmm(row.check_in)} → ${ddmm(row.check_out)}`,
      url: '?tab=hotel_bookings',
      data: { id: row.id },
    });
  }
}
