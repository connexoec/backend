import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Prisma,
  type SublimaClient,
  type SublimaOrder,
  type SublimaProduct,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

const OWNER = 'factory_profile_id';

/** Catálogo del taller. Lectura pública (anyone_reads_sublima_products). */
@Injectable()
export class SublimaProducts extends OwnedCrud<SublimaProduct> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.sublimaProduct, events, {
      table: 'sublima_products',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.SublimaProductScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }
}

@Injectable()
export class SublimaOrders extends OwnedCrud<SublimaOrder> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.sublimaOrder, events, {
      table: 'sublima_orders',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.SublimaOrderScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_sublima_orders */
  protected override async afterCreate(row: SublimaOrder) {
    await this.notifications.notifyOwner(row.factory_profile_id, {
      type: 'order',
      title: 'Nuevo pedido mayorista 📦',
      body: 'Tienes un nuevo pedido mayorista.',
      url: '?tab=sublima_orders',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class SublimaClients extends OwnedCrud<SublimaClient> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.sublimaClient, events, {
      table: 'sublima_clients',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.SublimaClientScalarFieldEnum),
      orderBy: [{ is_vip: 'desc' }, { created_at: 'desc' }],
    });
  }
}
