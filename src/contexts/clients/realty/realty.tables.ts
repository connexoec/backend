import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Prisma,
  type RealtyAgent,
  type RealtyClient,
  type RealtyLead,
  type RealtyProperty,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

const OWNER = 'agency_profile_id';

/** Propiedades. Lectura pública (anyone_reads_properties). */
@Injectable()
export class RealtyProperties extends OwnedCrud<RealtyProperty> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.realtyProperty, events, {
      table: 'realty_properties',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.RealtyPropertyScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }
}

@Injectable()
export class RealtyAgents extends OwnedCrud<RealtyAgent> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.realtyAgent, events, {
      table: 'realty_agents',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.RealtyAgentScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }
}

@Injectable()
export class RealtyLeads extends OwnedCrud<RealtyLead> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.realtyLead, events, {
      table: 'realty_leads',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.RealtyLeadScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_realty_leads */
  protected override async afterCreate(row: RealtyLead) {
    await this.notifications.notifyOwner(row.agency_profile_id, {
      type: 'lead',
      title: 'Nuevo interesado 🏠',
      body: 'Tienes un nuevo interesado.',
      url: '?tab=realty_leads',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class RealtyClients extends OwnedCrud<RealtyClient> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.realtyClient, events, {
      table: 'realty_clients',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.RealtyClientScalarFieldEnum),
      orderBy: [{ is_vip: 'desc' }, { created_at: 'desc' }],
    });
  }
}
