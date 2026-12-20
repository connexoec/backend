import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Prisma,
  type StageClass,
  type StageClassBooking,
  type StageFan,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

/** Clases de la academia. Lectura pública de las activas (stage_classes_public_read). */
@Injectable()
export class StageClasses extends OwnedCrud<StageClass> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.stageClass, events, {
      table: 'stage_classes',
      ownerColumn: 'stage_profile_id',
      columns: Object.values(Prisma.StageClassScalarFieldEnum),
      orderBy: [{ start_time: 'asc' }],
    });
  }

  listActive(stageId: string) {
    return this.list(
      stageId,
      { is_active: true },
      { orderBy: [{ start_time: 'asc' }] },
    );
  }
}

@Injectable()
export class StageClassBookings extends OwnedCrud<StageClassBooking> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.stageClassBooking, events, {
      table: 'stage_class_bookings',
      ownerColumn: 'stage_profile_id',
      columns: Object.values(Prisma.StageClassBookingScalarFieldEnum),
      orderBy: [{ start_time: 'asc' }],
    });
  }

  /** tg_notify_stage_bookings: "Ana · Salsa · 24/12 19:00" */
  protected override async afterCreate(row: StageClassBooking) {
    const [, month, day] = formatDateOnly(row.class_date).split('-');
    await this.notifications.notifyOwner(row.stage_profile_id, {
      type: 'reservation',
      title: 'Nueva reserva de clase 🎶',
      body: `${row.customer_name} · ${row.class_name} · ${day}/${month} ${row.start_time ?? ''}`,
      url: '?tab=stage_classes',
      data: { id: row.id },
    });
  }
}

/** Fan base del artista (alta pública vía join_stage_fanbase). */
@Injectable()
export class StageFans extends OwnedCrud<StageFan> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.stageFan, events, {
      table: 'stage_fans',
      ownerColumn: 'profile_id',
      columns: Object.values(Prisma.StageFanScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_stage_fans */
  protected override async afterCreate(row: StageFan) {
    await this.notifications.notifyOwner(row.profile_id, {
      type: 'fan',
      title: 'Nuevo fan 🎤',
      body: 'Alguien se unió a tu fan base.',
      url: '?tab=stage_fans',
      data: { id: row.id },
    });
  }
}
