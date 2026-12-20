import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type PhotoBlock,
  type PhotoBooking,
  type PhotoGallery,
  type PhotoPackage,
  type PhotoQuote,
  type PhotoTeam,
  type PhotoWork,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { uniqueCode } from '../shared/codes.js';
import { OwnedCrud } from '../shared/owned-crud.js';
import { triggerError } from '../shared/trigger-error.js';
import { bookingMinutes } from './photo-time.js';

const OWNER = 'photo_profile_id';
type Values = Record<string, unknown>;

const trimTo = (v: unknown, n: number) =>
  typeof v === 'string' ? v.trim().slice(0, n) : v;

/** Portafolio. Lectura pública de las series visibles. Límite por plan (tg_photo_guard). */
@Injectable()
export class PhotoWorks extends OwnedCrud<PhotoWork> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly profiles: BusinessProfileService,
  ) {
    super(db.photoWork, events, {
      table: 'photo_works',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.PhotoWorkScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }],
    });
  }

  listVisible(ownerId: string) {
    return this.list(ownerId, { is_visible: true });
  }

  protected override async beforeCreate(ownerId: string, values: Values) {
    const tier = await this.profiles.tier(ownerId);
    const limit = tier === 'ultra' ? null : tier === 'pro' ? 60 : 12;
    if (
      limit !== null &&
      (await this.db.photoWork.count({
        where: { photo_profile_id: ownerId },
      })) >= limit
    ) {
      throw triggerError(
        'works_limit',
        `Tu plan permite ${limit} series en el portafolio.`,
      );
    }
    return { ...values, title: trimTo(values.title, 160) };
  }
}

/** Paquetes. Lectura pública de los activos. Límite por plan. */
@Injectable()
export class PhotoPackages extends OwnedCrud<PhotoPackage> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly profiles: BusinessProfileService,
  ) {
    super(db.photoPackage, events, {
      table: 'photo_packages',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.PhotoPackageScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
  }

  listActive(ownerId: string) {
    return this.list(ownerId, { is_active: true });
  }

  protected override async beforeCreate(ownerId: string, values: Values) {
    const tier = await this.profiles.tier(ownerId);
    const limit = tier === 'ultra' ? null : tier === 'pro' ? 12 : 3;
    if (
      limit !== null &&
      (await this.db.photoPackage.count({
        where: { photo_profile_id: ownerId },
      })) >= limit
    ) {
      throw triggerError(
        'packages_limit',
        `Tu plan permite ${limit} paquetes.`,
      );
    }
    return { ...values, name: trimTo(values.name, 160) };
  }
}

/** Equipo de fotógrafos (solo ULTRA). Lectura pública de los activos. */
@Injectable()
export class PhotoTeamMembers extends OwnedCrud<PhotoTeam> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly profiles: BusinessProfileService,
  ) {
    super(db.photoTeam, events, {
      table: 'photo_team',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.PhotoTeamScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }],
    });
  }

  listActive(ownerId: string) {
    return this.list(ownerId, { is_active: true });
  }

  protected override async beforeCreate(ownerId: string, values: Values) {
    if ((await this.profiles.tier(ownerId)) !== 'ultra') {
      throw triggerError(
        'team_requires_ultra',
        'El equipo de fotógrafos es del plan ULTRA.',
      );
    }
    return values;
  }
}

@Injectable()
export class PhotoBlocks extends OwnedCrud<PhotoBlock> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.photoBlock, events, {
      table: 'photo_blocks',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.PhotoBlockScalarFieldEnum),
      orderBy: [{ date_from: 'asc' }],
    });
  }
}

/**
 * Sesiones. tg_photo_booking_fill (minutos y código al cargar a mano) y
 * tg_notify_photo_bookings (solo las pendientes: las del dueño no se avisan).
 */
@Injectable()
export class PhotoBookings extends OwnedCrud<PhotoBooking> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.photoBooking, events, {
      table: 'photo_bookings',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.PhotoBookingScalarFieldEnum),
      orderBy: [{ session_date: 'asc' }, { start_min: 'asc' }],
    });
  }

  newCode(ownerId: string) {
    return uniqueCode(
      async (c) =>
        (await this.db.photoBooking.count({
          where: { photo_profile_id: ownerId, confirmation_code: c },
        })) > 0,
      6,
    );
  }

  protected override async beforeCreate(ownerId: string, values: Values) {
    const code =
      typeof values.confirmation_code === 'string'
        ? values.confirmation_code.trim()
        : '';
    return {
      ...values,
      ...bookingMinutes(values),
      confirmation_code: code || (await this.newCode(ownerId)),
    };
  }

  protected override beforeUpdate(old: PhotoBooking, changes: Values) {
    if (!(
      'start_time' in changes ||
      'end_time' in changes ||
      'full_day' in changes
    ))
      return Promise.resolve(changes);
    return Promise.resolve({
      ...changes,
      ...bookingMinutes({ ...old, ...changes }),
    });
  }

  /** tg_notify_photo_bookings */
  protected override async afterCreate(row: PhotoBooking) {
    if (row.status !== 'pendiente') return;
    const [, m, d] = formatDateOnly(row.session_date).split('-');
    await this.notifications.notifyOwner(row.photo_profile_id, {
      type: 'reservation',
      title: 'Nueva reserva de sesión 📸',
      body: `${row.customer_name} · ${row.package_name} · ${d}/${m}${row.full_day ? ' (día completo)' : ` ${row.start_time}`}`,
      url: '?tab=photo_sessions',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class PhotoQuotes extends OwnedCrud<PhotoQuote> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.photoQuote, events, {
      table: 'photo_quotes',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.PhotoQuoteScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_photo_quotes */
  protected override async afterCreate(row: PhotoQuote) {
    await this.notifications.notifyOwner(row.photo_profile_id, {
      type: 'lead',
      title: 'Nueva solicitud de cotización 📋',
      body: `${row.customer_name} · ${row.session_type}`,
      url: '?tab=photo_sessions',
      data: { id: row.id },
    });
  }
}

/**
 * Galerías de entrega. tg_photo_guard (PRO/ULTRA; PRO hasta 5 activas; código
 * y PIN normalizados) y tg_notify_photo_galleries (el cliente envió favoritas).
 */
@Injectable()
export class PhotoGalleries extends OwnedCrud<PhotoGallery> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly profiles: BusinessProfileService,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.photoGallery, events, {
      table: 'photo_galleries',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.PhotoGalleryScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  protected override beforeCreate(ownerId: string, values: Values) {
    return this.guard(ownerId, null, values);
  }

  protected override beforeUpdate(old: PhotoGallery, changes: Values) {
    return this.guard(old.photo_profile_id, old, changes);
  }

  protected override async afterUpdate(row: PhotoGallery, old: PhotoGallery) {
    await this.notifyFavorites(row, old);
    return row;
  }

  /** tg_photo_guard (rama photo_galleries) */
  private async guard(
    ownerId: string,
    old: PhotoGallery | null,
    values: Values,
  ) {
    const tier = await this.profiles.tier(ownerId);
    if (tier === 'conecta') {
      throw triggerError(
        'galleries_requires_pro',
        'Las galerías de entrega son de los planes PRO y ULTRA.',
      );
    }
    const status =
      (values.status as string | undefined) ?? old?.status ?? 'activa';
    if (
      tier === 'pro' &&
      status === 'activa' &&
      (old === null || old.status !== 'activa')
    ) {
      const active = await this.db.photoGallery.count({
        where: {
          photo_profile_id: ownerId,
          status: 'activa',
          ...(old && { id: { not: old.id } }),
        },
      });
      if (active >= 5) {
        throw triggerError(
          'galleries_limit',
          'Tu plan permite 5 galerías de entrega activas. Archiva una para crear otra.',
        );
      }
    }
    const out = { ...values };
    if (typeof out.gallery_code === 'string')
      out.gallery_code = out.gallery_code.trim().toUpperCase();
    if (typeof out.pin === 'string') out.pin = out.pin.trim();
    return out;
  }

  /** tg_notify_photo_galleries */
  async notifyFavorites(row: PhotoGallery, old: PhotoGallery) {
    if (row.favorites_sent_at === null) return;
    if (old.favorites_sent_at?.getTime() === row.favorites_sent_at.getTime())
      return;
    const count = Array.isArray(row.favorites) ? row.favorites.length : 0;
    await this.notifications.notifyOwner(row.photo_profile_id, {
      type: 'lead',
      title: 'Tu cliente eligió sus fotos 💛',
      body: `${row.client_name} envió ${count} favoritas de «${row.title}»`,
      url: '?tab=photo_deliveries',
      data: { id: row.id },
    });
  }
}
