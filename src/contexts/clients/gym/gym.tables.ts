import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type GymBooking,
  type GymCheckin,
  type GymClass,
  type GymCoach,
  type GymLead,
  type GymMember,
  type GymPlan,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

const OWNER = 'gym_profile_id';

/** Planes. Lectura pública de los disponibles (gym_plans_public_read). */
@Injectable()
export class GymPlans extends OwnedCrud<GymPlan> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gymPlan, events, {
      table: 'gym_plans',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.GymPlanScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { price: 'asc' }],
    });
  }

  listAvailable(gymId: string) {
    return this.list(gymId, { is_available: true });
  }
}

/** Clases semanales. Lectura pública de las activas. */
@Injectable()
export class GymClasses extends OwnedCrud<GymClass> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gymClass, events, {
      table: 'gym_classes',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.GymClassScalarFieldEnum),
      orderBy: [{ start_time: 'asc' }],
    });
  }

  listActive(gymId: string) {
    return this.list(gymId, { is_active: true });
  }
}

/** Entrenadores. Lectura pública de los activos. */
@Injectable()
export class GymCoaches extends OwnedCrud<GymCoach> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gymCoach, events, {
      table: 'gym_coaches',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.GymCoachScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
  }

  listActive(gymId: string) {
    return this.list(
      gymId,
      { is_active: true },
      { orderBy: [{ sort_order: 'asc' }] },
    );
  }
}

@Injectable()
export class GymBookings extends OwnedCrud<GymBooking> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.gymBooking, events, {
      table: 'gym_bookings',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.GymBookingScalarFieldEnum),
      orderBy: [{ start_time: 'asc' }],
    });
  }

  /** tg_notify_gym_bookings: "Ana · Spinning · 24/12 07:00" */
  protected override async afterCreate(row: GymBooking) {
    const [, month, day] = formatDateOnly(row.class_date).split('-');
    await this.notifications.notifyOwner(row.gym_profile_id, {
      type: 'reservation',
      title: 'Nueva reserva de clase 📅',
      body: `${row.customer_name} · ${row.class_name} · ${day}/${month} ${row.start_time ?? ''}`,
      url: '?tab=gym_classes',
      data: { id: row.id },
    });
  }
}

const LEAD_TITLES: Record<string, string> = {
  prueba: 'Nueva clase de prueba 💪',
  inscripcion: 'Nueva inscripción 🏋️',
};

@Injectable()
export class GymLeads extends OwnedCrud<GymLead> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.gymLead, events, {
      table: 'gym_leads',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.GymLeadScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_gym_leads */
  protected override async afterCreate(row: GymLead) {
    await this.notifications.notifyOwner(row.gym_profile_id, {
      type: 'lead',
      title: LEAD_TITLES[row.request_type] ?? 'Nueva consulta 💬',
      body: row.name + (row.plan_name !== null ? ` · ${row.plan_name}` : ''),
      url: '?tab=gym_leads',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class GymMembers extends OwnedCrud<GymMember> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gymMember, events, {
      table: 'gym_members',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.GymMemberScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }
}

@Injectable()
export class GymCheckins extends OwnedCrud<GymCheckin> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gymCheckin, events, {
      table: 'gym_checkins',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.GymCheckinScalarFieldEnum),
      orderBy: [{ checked_at: 'desc' }],
    });
  }
}
