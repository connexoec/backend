import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { SublimaPublicController } from './sublima-public.controller.js';
import { SublimaPublicService } from './sublima-public.service.js';
import {
  SublimaClients,
  SublimaOrders,
  SublimaProducts,
} from './sublima.tables.js';

/** Vertical sublimados: panel del taller (factory_profile_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    OwnedCrudController({
      path: 'clients/sublima/products',
      crud: SublimaProducts,
    }),
    OwnedCrudController({
      path: 'clients/sublima/orders',
      crud: SublimaOrders,
    }),
    OwnedCrudController({
      path: 'clients/sublima/clients',
      crud: SublimaClients,
    }),
    SublimaPublicController,
  ],
  providers: [
    SublimaProducts,
    SublimaOrders,
    SublimaClients,
    SublimaPublicService,
  ],
  exports: [SublimaProducts],
})
export class ClientsSublimaModule {}
