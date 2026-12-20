import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type BarberClient,
  type BarberReservation,
  type BarberStaff,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

const OWNER = 'barber_id';

@Injectable()
export class BarberReservations extends OwnedCrud<BarberReservation> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.barberReservation, events, {
      table: 'barber_reservations',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BarberReservationScalarFieldEnum),
      orderBy: [{ reservation_date: 'asc' }, { reservation_time: 'asc' }],
    });
  }

  /** tg_notify_barber_reservations */
  protected override async afterCreate(row: BarberReservation) {
    await this.notifications.notifyOwner(row.barber_id, {
      type: 'reservation',
      title: 'Nueva reserva ✂️',
      body: 'Tienes una nueva reserva.',
      url: '?tab=barber_reservations',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class BarberClients extends OwnedCrud<BarberClient> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.barberClient, events, {
      table: 'barber_clients',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BarberClientScalarFieldEnum),
      orderBy: [{ is_vip: 'desc' }, { created_at: 'desc' }],
    });
  }
}

/** Barberos. Lectura pública de los activos (barber_staff_public_read). */
@Injectable()
export class BarberStaffMembers extends OwnedCrud<BarberStaff> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.barberStaff, events, {
      table: 'barber_staff',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BarberStaffScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
  }

  listActive(barberId: string) {
    return this.list(
      barberId,
      { is_active: true },
      { orderBy: [{ sort_order: 'asc' }] },
    );
  }
}
