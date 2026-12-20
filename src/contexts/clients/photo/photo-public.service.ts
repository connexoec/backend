import { Inject, Injectable } from '@nestjs/common';
import {
  type PhotoGallery,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import {
  BusinessProfileService,
  settingText,
} from '../shared/business-profile.service.js';
import {
  addDays,
  asDate,
  clamp,
  clip,
  intSetting,
  localNow,
  validTimeZone,
} from '../shared/business-time.js';
import { blankToNull, uniqueCode } from '../shared/codes.js';
import {
  DEFAULT_WORKING_HOURS,
  photoHhmm,
  photoMinutes,
} from './photo-time.js';
import { PhotoBookings, PhotoGalleries, PhotoQuotes } from './photo.tables.js';
import { equalsIgnoreCase } from '../../../core/database/equals-ignore-case.js';

const LIVE = ['pendiente', 'confirmada'];
const HOUR = 3_600_000;
const MINUTE = 60_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const round2 = (d: Prisma.Decimal) =>
  d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export interface BookPhotoInput {
  packageId: string;
  date?: string | null;
  start?: string | null;
  hours?: number | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  locationKind?: string | null;
  locationText?: string | null;
  people?: number | null;
  notes?: string | null;
  photographerId?: string | null;
  campaign?: string | null;
}

export interface PhotoQuoteInput {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  sessionType?: string | null;
  eventDate?: string | null;
  location?: string | null;
  people?: number | null;
  budget?: string | null;
  details?: string | null;
  packageId?: string | null;
  campaign?: string | null;
}

interface WorkingDay {
  day?: unknown;
  isOpen?: unknown;
  openTime?: unknown;
  closeTime?: unknown;
}

/** Port de las RPC públicas del fotógrafo. */
@Injectable()
export class PhotoPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly profiles: BusinessProfileService,
    private readonly bookings: PhotoBookings,
    private readonly quotes: PhotoQuotes,
    private readonly galleries: PhotoGalleries,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** `_photo_now` como fecha, hora y milisegundos de la hora local "sin zona". */
  async now(owner: string) {
    const settings = await this.profiles.settings(owner, 'photo_settings');
    const local = localNow(this.clock.now(), validTimeZone(settings.timezone));
    return {
      settings,
      today: local.date,
      localMs: Date.parse(`${local.date}T${local.time}Z`),
    };
  }

  /** get_photo_availability */
  async availability(owner: string, from?: string | null, to?: string | null) {
    if ((await this.profiles.tier(owner)) === 'conecta' || !from || !to)
      return { bookings: [], blocks: [] };
    const end = to < addDays(from, 190) ? to : addDays(from, 190);
    const [bookings, blocks] = await Promise.all([
      this.db.photoBooking.findMany({
        where: {
          photo_profile_id: owner,
          status: { in: LIVE },
          session_date: { gte: asDate(from), lte: asDate(end) },
        },
        orderBy: [{ session_date: 'asc' }, { start_min: 'asc' }],
        select: { session_date: true, start_min: true, end_min: true },
      }),
      this.db.photoBlock.findMany({
        where: {
          photo_profile_id: owner,
          date_to: { gte: asDate(from) },
          date_from: { lte: asDate(end) },
        },
        orderBy: { date_from: 'asc' },
        select: { date_from: true, date_to: true },
      }),
    ]);
    return {
      bookings: bookings.map((b) => ({
        date: formatDateOnly(b.session_date),
        start: b.start_min,
        end: b.end_min,
      })),
      blocks: blocks.map((b) => ({
        from: formatDateOnly(b.date_from),
        to: formatDateOnly(b.date_to),
      })),
    };
  }

  /** book_photo_session */
  async book(owner: string, input: BookPhotoInput) {
    const tier = await this.profiles.tier(owner);
    if (tier === 'conecta') return { ok: false, error: 'booking_unavailable' };
    const { settings, today, localMs } = await this.now(owner);
    if (settingText(settings.bookingEnabled) === 'false')
      return { ok: false, error: 'booking_unavailable' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    let location = blankToNull(input.locationKind) ?? 'estudio';
    if (!['estudio', 'domicilio', 'exterior'].includes(location))
      location = 'estudio';

    const pkg = await this.db.photoPackage.findFirst({
      where: { id: input.packageId, photo_profile_id: owner, is_active: true },
    });
    if (!pkg || pkg.mode !== 'reserva')
      return { ok: false, error: 'package_unavailable' };
    if (pkg.kind === 'estudio') location = 'estudio';

    const hourAgo = new Date(this.clock.now().getTime() - HOUR);
    const recent = { photo_profile_id: owner, created_at: { gt: hourAgo } };
    const contact = [
      ...(phone ? [{ customer_phone: phone }] : []),
      ...(email ? [{ customer_email: equalsIgnoreCase(email) }] : []),
    ];
    if (
      (await this.db.photoBooking.count({ where: recent })) >= 120 ||
      (await this.db.photoBooking.count({
        where: { ...recent, OR: contact },
      })) >= 8
    ) {
      return { ok: false, error: 'rate_limited' };
    }

    const ahead = clamp(intSetting(settings.bookingDaysAhead, 60), 1, 180);
    const notice = clamp(intSetting(settings.minNoticeHours, 12), 0, 720);
    const slot = clamp(intSetting(settings.slotMinutes, 60), 15, 240);
    const parallel =
      tier === 'ultra'
        ? clamp(intSetting(settings.parallelSessions, 1), 1, 10)
        : 1;

    const date = input.date;
    if (!date || date < today || date > addDays(today, ahead))
      return { ok: false, error: 'date_out_of_range' };
    const blocked = await this.db.photoBlock.count({
      where: {
        photo_profile_id: owner,
        date_from: { lte: asDate(date) },
        date_to: { gte: asDate(date) },
      },
    });
    if (blocked) return { ok: false, error: 'day_blocked' };

    const hours = Array.isArray(settings.workingHours)
      ? (settings.workingHours as WorkingDay[])
      : settings.workingHours === undefined || settings.workingHours === null
        ? DEFAULT_WORKING_HOURS
        : [];
    const dow = asDate(date).getUTCDay();
    const day = hours.find(
      (d) => /^[0-6]$/.test(String(d?.day)) && Number(d.day) === dow,
    );
    if (!day || String(day.isOpen) === 'false')
      return { ok: false, error: 'day_closed' };
    const open = photoMinutes(day.openTime) ?? 540;
    const close = photoMinutes(day.closeTime) ?? 1080;

    let sessionHours: number | null = null;
    let duration = pkg.duration_min;
    if (pkg.hourly) {
      sessionHours = input.hours ?? pkg.min_hours;
      if (sessionHours < pkg.min_hours || sessionHours > pkg.max_hours)
        return { ok: false, error: 'hours_out_of_range' };
      duration = sessionHours * 60;
    }

    let start = 0;
    let end = 1439;
    if (!pkg.full_day) {
      const s = photoMinutes(input.start);
      if (s === null) return { ok: false, error: 'time_required' };
      start = s;
      end = s + duration;
      if (start < open || end > close)
        return { ok: false, error: 'outside_hours' };
      if ((start - open) % slot !== 0) return { ok: false, error: 'bad_slot' };
    }
    const startsMs =
      Date.parse(`${date}T00:00:00Z`) + (pkg.full_day ? open : start) * MINUTE;
    if (startsMs < localMs + notice * HOUR)
      return { ok: false, error: 'too_soon' };

    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${owner + date}, 7))`;
      const sameDay = await tx.photoBooking.findMany({
        where: {
          photo_profile_id: owner,
          session_date: asDate(date),
          status: { in: LIVE },
        },
        select: { start_min: true, end_min: true },
      });
      const points = [
        start,
        ...sameDay
          .filter((b) => b.start_min > start && b.start_min < end)
          .map((b) => b.start_min),
      ];
      const busiest = Math.max(
        0,
        ...points.map(
          (m) =>
            sameDay.filter((b) => b.start_min <= m && m < b.end_min).length,
        ),
      );
      if (busiest >= parallel) return { ok: false, error: 'slot_taken' };

      const photographer =
        input.photographerId && tier === 'ultra'
          ? await tx.photoTeam.findFirst({
              where: {
                id: input.photographerId,
                photo_profile_id: owner,
                is_active: true,
              },
              select: { id: true, name: true },
            })
          : null;
      const total = round2(
        pkg.price.times(pkg.hourly ? (sessionHours ?? 1) : 1),
      );
      const deposit = round2(total.times(pkg.deposit_percent).dividedBy(100));
      const code = await uniqueCode(
        async (c) =>
          (await tx.photoBooking.count({
            where: { photo_profile_id: owner, confirmation_code: c },
          })) > 0,
        6,
      );
      const people =
        input.people && input.people >= 1 && input.people <= 500
          ? input.people
          : null;
      const row = await tx.photoBooking.create({
        data: {
          photo_profile_id: owner,
          package_id: pkg.id,
          package_name: pkg.name,
          package_kind: pkg.kind,
          session_date: asDate(date),
          start_time: photoHhmm(start),
          end_time: photoHhmm(end),
          start_min: start,
          end_min: end,
          hours: sessionHours,
          full_day: pkg.full_day,
          customer_name: name.slice(0, 120),
          customer_phone: clip(phone, 40),
          customer_email: clip(email, 160),
          location_kind: location,
          location_text: clip(blankToNull(input.locationText), 300),
          people,
          notes: clip(blankToNull(input.notes), 800),
          photographer_id: photographer?.id ?? null,
          photographer_name: photographer?.name ?? null,
          total,
          deposit_required: deposit,
          confirmation_code: code,
          source_campaign: clip(blankToNull(input.campaign), 80),
        },
      });
      await this.bookings.created(row);
      return {
        ok: true,
        confirmation_code: code,
        package_name: pkg.name,
        kind: pkg.kind,
        session_date: date,
        start_time: photoHhmm(start),
        end_time: photoHhmm(end),
        full_day: pkg.full_day,
        hours: sessionHours,
        total: total.toNumber(),
        deposit_required: deposit.toNumber(),
      };
    });
  }

  /** cancel_photo_booking */
  async cancel(owner: string, code: string | null | undefined) {
    const b = await this.findBooking(owner, code);
    if (!b) return { ok: false, error: 'not_found' };
    if (!LIVE.includes(b.status))
      return { ok: false, error: 'not_cancellable' };
    const { settings, localMs } = await this.now(owner);
    const hours = clamp(intSetting(settings.cancelHours, 48), 0, 720);
    const starts = b.session_date.getTime() + b.start_min * MINUTE;
    if (localMs > starts - hours * HOUR)
      return { ok: false, error: 'too_late', hours };
    const updated = await this.db.photoBooking.update({
      where: { id: b.id },
      data: { status: 'cancelada' },
    });
    await this.bookings.emit('UPDATE', updated, b);
    return { ok: true };
  }

  /** get_photo_booking_status */
  async bookingStatus(owner: string, code: string | null | undefined) {
    const b = await this.findBooking(owner, code);
    if (!b) return { found: false };
    return {
      found: true,
      code: b.confirmation_code,
      status: b.status,
      payment_status: b.payment_status,
      package_name: b.package_name,
      kind: b.package_kind,
      session_date: formatDateOnly(b.session_date),
      start_time: b.start_time,
      end_time: b.end_time,
      full_day: b.full_day,
      hours: b.hours,
      customer_name: b.customer_name,
      location_kind: b.location_kind,
      location_text: b.location_text,
      photographer_name: b.photographer_name,
      total: b.total.toNumber(),
      deposit_required: b.deposit_required.toNumber(),
      admin_note: b.admin_note,
    };
  }

  /** place_photo_quote */
  async placeQuote(owner: string, input: PhotoQuoteInput) {
    if (
      !(await this.db.profile.count({ where: { id: owner, theme: 'photo' } }))
    ) {
      return { ok: false, error: 'owner_not_found' };
    }
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    const type = blankToNull(input.sessionType);
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    if (email && !EMAIL.test(email))
      return { ok: false, error: 'email_invalid' };
    if (!type) return { ok: false, error: 'type_required' };

    const recent = {
      photo_profile_id: owner,
      created_at: { gt: new Date(this.clock.now().getTime() - HOUR) },
    };
    const contact = [
      ...(phone ? [{ customer_phone: phone }] : []),
      ...(email ? [{ customer_email: equalsIgnoreCase(email) }] : []),
    ];
    if (
      (await this.db.photoQuote.count({ where: recent })) >= 60 ||
      (await this.db.photoQuote.count({ where: { ...recent, OR: contact } })) >=
        5
    ) {
      return { ok: false, error: 'rate_limited' };
    }

    const { today } = await this.now(owner);
    const pkg = input.packageId
      ? await this.db.photoPackage.findFirst({
          where: {
            id: input.packageId,
            photo_profile_id: owner,
            is_active: true,
          },
          select: { id: true, name: true },
        })
      : null;
    const code = await uniqueCode(
      async (c) =>
        (await this.db.photoQuote.count({
          where: { photo_profile_id: owner, quote_code: c },
        })) > 0,
      5,
      'Q-',
    );
    const ev = input.eventDate;
    const eventDate =
      ev && ev >= addDays(today, -1) && ev <= addDays(today, 1100)
        ? asDate(ev)
        : null;
    const people =
      input.people && input.people >= 1 && input.people <= 5000
        ? input.people
        : null;
    const row = await this.db.photoQuote.create({
      data: {
        photo_profile_id: owner,
        package_id: pkg?.id ?? null,
        package_name: pkg?.name ?? null,
        quote_code: code,
        customer_name: name.slice(0, 120),
        customer_phone: clip(phone, 40),
        customer_email: clip(email, 160),
        session_type: type.slice(0, 120),
        event_date: eventDate,
        location_text: clip(blankToNull(input.location), 300),
        people,
        budget: clip(blankToNull(input.budget), 80),
        details: clip(blankToNull(input.details), 1500),
        source_campaign: clip(blankToNull(input.campaign), 80),
      },
    });
    await this.quotes.created(row);
    return { ok: true, quote_code: code };
  }

  /** get_photo_quote_status */
  async quoteStatus(owner: string, code: string | null | undefined) {
    const q = await this.db.photoQuote.findFirst({
      where: {
        photo_profile_id: owner,
        quote_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!q) return { found: false };
    return {
      found: true,
      code: q.quote_code,
      status: q.status,
      customer_name: q.customer_name,
      session_type: q.session_type,
      event_date: q.event_date ? formatDateOnly(q.event_date) : null,
      package_name: q.package_name,
      quoted_total: q.quoted_total?.toNumber() ?? null,
      admin_note: q.admin_note,
    };
  }

  /** _photo_gallery_open: PIN con bloqueo por intentos fallidos. */
  private async openGallery(
    owner: string,
    rawCode: string | null | undefined,
    rawPin: string | null | undefined,
  ): Promise<{ gallery: PhotoGallery } | { error: string }> {
    const code = (rawCode ?? '').trim().toUpperCase();
    const pin = (rawPin ?? '').trim();
    if ((await this.profiles.tier(owner)) === 'conecta')
      return { error: 'galleries_unavailable' };
    const now = this.clock.now().getTime();
    await this.db.photoGalleryAttempt.deleteMany({
      where: { created_at: { lt: new Date(now - 24 * HOUR) } },
    });
    const window = {
      photo_profile_id: owner,
      created_at: { gt: new Date(now - 10 * MINUTE) },
    };
    if (
      (await this.db.photoGalleryAttempt.count({
        where: { ...window, gallery_code: code },
      })) >= 8 ||
      (await this.db.photoGalleryAttempt.count({ where: window })) >= 80
    ) {
      return { error: 'locked' };
    }
    const gallery = await this.db.photoGallery.findFirst({
      where: {
        photo_profile_id: owner,
        gallery_code: code,
        status: 'activa',
        pin: equalsIgnoreCase(pin),
      },
    });
    if (!gallery) {
      await this.db.photoGalleryAttempt.create({
        data: { photo_profile_id: owner, gallery_code: code.slice(0, 40) },
      });
      return { error: 'invalid' };
    }
    const { today } = await this.now(owner);
    if (gallery.expires_at && formatDateOnly(gallery.expires_at) < today)
      return { error: 'expired' };
    return { gallery };
  }

  /** get_photo_gallery */
  async gallery(
    owner: string,
    code: string | null | undefined,
    pin: string | null | undefined,
  ) {
    const opened = await this.openGallery(owner, code, pin);
    if ('error' in opened) return { ok: false, error: opened.error };
    const g = opened.gallery;
    const updated = await this.db.photoGallery.update({
      where: { id: g.id },
      data: { views: { increment: 1 } },
    });
    await this.galleries.emit('UPDATE', updated, g);
    return {
      ok: true,
      title: g.title,
      client_name: g.client_name,
      note: g.note,
      photos: g.photos,
      allow_download: g.allow_download,
      download_url: g.download_url,
      favorites: g.favorites,
      favorites_limit: g.favorites_limit,
      favorites_note: g.favorites_note,
      favorites_sent_at: g.favorites_sent_at,
      expires_at: g.expires_at ? formatDateOnly(g.expires_at) : null,
    };
  }

  /** set_photo_favorites */
  async setFavorites(
    owner: string,
    input: {
      code?: string | null;
      pin?: string | null;
      favorites?: unknown;
      note?: string | null;
      send?: boolean;
    },
  ) {
    const opened = await this.openGallery(owner, input.code, input.pin);
    if ('error' in opened) return { ok: false, error: opened.error };
    const g = opened.gallery;
    if (!Array.isArray(input.favorites))
      return { ok: false, error: 'favorites_invalid' };
    const photoIds = new Set(
      (Array.isArray(g.photos) ? g.photos : []).map((p) =>
        p && typeof p === 'object' && !Array.isArray(p) && 'id' in p
          ? String(p.id as string)
          : '',
      ),
    );
    // jsonb_array_elements_text + DISTINCT (orden de texto, como jsonb_agg(DISTINCT)).
    const valid = [
      ...new Set(
        input.favorites.map((f) =>
          typeof f === 'string' ? f : JSON.stringify(f),
        ),
      ),
    ]
      .filter((f) => photoIds.has(f))
      .sort();
    if (g.favorites_limit !== null && valid.length > g.favorites_limit) {
      return { ok: false, error: 'limit_exceeded', limit: g.favorites_limit };
    }
    const send = input.send === true;
    const updated = await this.db.photoGallery.update({
      where: { id: g.id },
      data: {
        favorites: valid,
        ...(send && {
          favorites_note: clip(blankToNull(input.note), 800),
          favorites_sent_at: this.clock.now(),
        }),
      },
    });
    await this.galleries.emit('UPDATE', updated, g);
    await this.galleries.notifyFavorites(updated, g);
    return { ok: true, count: valid.length, sent: send };
  }

  private findBooking(owner: string, code: string | null | undefined) {
    return this.db.photoBooking.findFirst({
      where: {
        photo_profile_id: owner,
        confirmation_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
  }
}
