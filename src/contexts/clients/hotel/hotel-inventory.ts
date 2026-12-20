import {
  type HotelBlock,
  type HotelRate,
  type HotelRoom,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { addDays } from '../shared/business-time.js';

const ZERO = new Prisma.Decimal(0);
const round2 = (d: Prisma.Decimal) =>
  d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export interface LiveBooking {
  room_id: string | null;
  check_in: Date;
  check_out: Date;
  rooms_count: number;
}

/** Noches entre check-in y check-out: [in, out). */
export function nightsOf(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) out.push(d);
  return out;
}

const within = (night: string, from: Date, to: Date) =>
  formatDateOnly(from) <= night && night <= formatDateOnly(to);

/**
 * Tarifas, bloqueos y reservas vivas de un hotel en un rango, para calcular
 * en memoria `_hotel_nightly`, `_hotel_quote` y `_hotel_units_free`.
 */
export class HotelInventory {
  constructor(
    private readonly ultra: boolean,
    private readonly rates: readonly HotelRate[],
    private readonly blocks: readonly HotelBlock[],
    private readonly bookings: readonly LiveBooking[],
  ) {}

  /** _hotel_nightly: tarifa de temporada (solo ultra; la de la habitación gana a la general). */
  nightly(room: HotelRoom, night: string): Prisma.Decimal {
    let price = room.base_price;
    if (this.ultra) {
      const rate = this.rates
        .filter(
          (r) =>
            r.is_active &&
            (r.room_id === room.id || r.room_id === null) &&
            within(night, r.date_from, r.date_to),
        )
        .sort(
          (a, b) =>
            Number(b.room_id !== null) - Number(a.room_id !== null) ||
            b.created_at.getTime() - a.created_at.getTime(),
        )[0];
      if (rate) {
        price =
          rate.price_mode === 'fijo'
            ? rate.value
            : room.base_price.times(rate.value.dividedBy(100).plus(1));
      }
    }
    return round2(Prisma.Decimal.max(price, ZERO));
  }

  /** _hotel_quote */
  quote(room: HotelRoom, checkIn: string, checkOut: string): Prisma.Decimal {
    return nightsOf(checkIn, checkOut).reduce(
      (sum, night) => sum.plus(this.nightly(room, night)),
      ZERO,
    );
  }

  /** _hotel_units_free: mínimo de unidades libres en todas las noches. */
  unitsFree(room: HotelRoom, checkIn: string, checkOut: string): number {
    const nights = nightsOf(checkIn, checkOut);
    if (nights.length === 0) return Math.max(room.units, 0);
    const free = nights.map((night) => {
      const occupied = this.bookings
        .filter(
          (b) =>
            b.room_id === room.id &&
            formatDateOnly(b.check_in) <= night &&
            formatDateOnly(b.check_out) > night,
        )
        .reduce((n, b) => n + b.rooms_count, 0);
      const blocked = this.ultra
        ? this.blocks
            .filter(
              (b) =>
                (b.room_id === room.id || b.room_id === null) &&
                within(night, b.date_from, b.date_to),
            )
            .reduce((n, b) => n + (b.units_blocked ?? room.units), 0)
        : 0;
      return room.units - occupied - blocked;
    });
    return Math.max(Math.min(...free), 0);
  }
}

export { round2 };
