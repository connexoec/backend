import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { RealtyPublicController } from './realty-public.controller.js';
import { RealtyPublicService } from './realty-public.service.js';
import {
  RealtyAgents,
  RealtyClients,
  RealtyLeads,
  RealtyProperties,
} from './realty.tables.js';

/** Vertical inmobiliaria: panel de la agencia (agency_profile_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    OwnedCrudController({
      path: 'clients/realty/properties',
      crud: RealtyProperties,
    }),
    OwnedCrudController({ path: 'clients/realty/agents', crud: RealtyAgents }),
    OwnedCrudController({ path: 'clients/realty/leads', crud: RealtyLeads }),
    OwnedCrudController({
      path: 'clients/realty/clients',
      crud: RealtyClients,
    }),
    RealtyPublicController,
  ],
  providers: [
    RealtyProperties,
    RealtyAgents,
    RealtyLeads,
    RealtyClients,
    RealtyPublicService,
  ],
})
export class ClientsRealtyModule {}
