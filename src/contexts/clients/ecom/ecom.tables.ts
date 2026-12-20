import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type EcomAppointment,
  type EcomClient,
  type EcomOrder,
  type EcomStaff,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

const OWNER = 'seller_id';

/** Pedidos de la tienda (entran por place_ecom_order; el dueño no los crea a mano). */
@Injectable()
export class EcomOrders extends OwnedCrud<EcomOrder> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.ecomOrder, events, {
      table: 'ecom_orders',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.EcomOrderScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_ecom_orders */
  protected override async afterCreate(row: EcomOrder) {
    await this.notifications.notifyOwner(row.seller_id, {
      type: 'order',
      title: 'Nuevo pedido 🛍️',
      body: 'Tienes un nuevo pedido en tu tienda.',
      url: '?tab=ecom_orders',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class EcomAppointments extends OwnedCrud<EcomAppointment> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.ecomAppointment, events, {
      table: 'ecom_appointments',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.EcomAppointmentScalarFieldEnum),
      orderBy: [{ appointment_date: 'asc' }, { appointment_time: 'asc' }],
    });
  }

  /** tg_notify_ecom_appointments: "Ana · 24/12 10:00 · Carla" */
  protected override async afterCreate(row: EcomAppointment) {
    const [, month, day] = formatDateOnly(row.appointment_date).split('-');
    await this.notifications.notifyOwner(row.seller_id, {
      type: 'reservation',
      title: 'Nueva cita 📅',
      body:
        `${row.customer_name ?? 'Un cliente'} · ${day}/${month} ${row.appointment_time}` +
        (row.staff_name !== null ? ` · ${row.staff_name}` : ''),
      url: '?tab=ecom_appointments',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class EcomClients extends OwnedCrud<EcomClient> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.ecomClient, events, {
      table: 'ecom_clients',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.EcomClientScalarFieldEnum),
      orderBy: [{ is_vip: 'desc' }, { created_at: 'desc' }],
    });
  }
}

/** Equipo que atiende citas. Lectura pública de los activos (ecom_staff_public_read). */
@Injectable()
export class EcomStaffMembers extends OwnedCrud<EcomStaff> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.ecomStaff, events, {
      table: 'ecom_staff',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.EcomStaffScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
  }

  listActive(sellerId: string) {
    return this.list(
      sellerId,
      { is_active: true },
      { orderBy: [{ sort_order: 'asc' }] },
    );
  }
}
