import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type GastroClient,
  type GastroInventory,
  type GastroPurchase,
  type GastroReservation,
  type Order,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import {
  OwnedCrud,
  type OwnedCrudOptions,
  ownedChangesSchema,
} from '../shared/owned-crud.js';

/**
 * Tablas de gastro: el restaurante (restaurant_id) tiene acceso total a las
 * suyas (políticas owner_all_*). Pedidos y reservas también entran por las RPC
 * públicas; cada alta avisa al dueño (antes, triggers tg_notify_*).
 */
const table = (
  name: string,
  columns: Record<string, string>,
): OwnedCrudOptions => ({
  table: name,
  ownerColumn: 'restaurant_id',
  columns: Object.values(columns),
});

export const GASTRO_TABLES = {
  orders: table('orders', Prisma.OrderScalarFieldEnum),
  reservations: table(
    'gastro_reservations',
    Prisma.GastroReservationScalarFieldEnum,
  ),
  clients: table('gastro_clients', Prisma.GastroClientScalarFieldEnum),
  inventory: table('gastro_inventory', Prisma.GastroInventoryScalarFieldEnum),
  purchases: table('gastro_purchases', Prisma.GastroPurchaseScalarFieldEnum),
};

export const gastroSchemas = {
  orders: ownedChangesSchema(GASTRO_TABLES.orders),
  reservations: ownedChangesSchema(GASTRO_TABLES.reservations),
  clients: ownedChangesSchema(GASTRO_TABLES.clients),
  inventory: ownedChangesSchema(GASTRO_TABLES.inventory),
  purchases: ownedChangesSchema(GASTRO_TABLES.purchases),
};

@Injectable()
export class GastroOrders extends OwnedCrud<Order> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.order, events, {
      ...GASTRO_TABLES.orders,
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_orders */
  protected override async afterCreate(row: Order) {
    await this.notifications.notifyOwner(row.restaurant_id, {
      type: 'order',
      title: 'Nuevo pedido 🧾',
      body: 'Has recibido un nuevo pedido.',
      url: '?tab=orders',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class GastroReservations extends OwnedCrud<GastroReservation> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.gastroReservation, events, {
      ...GASTRO_TABLES.reservations,
      orderBy: [{ reservation_date: 'asc' }, { reservation_time: 'asc' }],
    });
  }

  /** tg_notify_gastro_reservations */
  protected override async afterCreate(row: GastroReservation) {
    await this.notifications.notifyOwner(row.restaurant_id, {
      type: 'reservation',
      title: 'Nueva reserva 📅',
      body: 'Has recibido una nueva reserva.',
      url: '?tab=reservations',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class GastroClients extends OwnedCrud<GastroClient> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gastroClient, events, {
      ...GASTRO_TABLES.clients,
      orderBy: [{ is_vip: 'desc' }, { created_at: 'desc' }],
    });
  }
}

@Injectable()
export class GastroInventoryItems extends OwnedCrud<GastroInventory> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gastroInventory, events, {
      ...GASTRO_TABLES.inventory,
      orderBy: [{ name: 'asc' }],
    });
  }
}

@Injectable()
export class GastroPurchases extends OwnedCrud<GastroPurchase> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.gastroPurchase, events, {
      ...GASTRO_TABLES.purchases,
      orderBy: [{ created_at: 'desc' }],
    });
  }
}
