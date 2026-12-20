import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { EcomPublicController } from './ecom-public.controller.js';
import { EcomPublicService } from './ecom-public.service.js';
import {
  EcomAppointments,
  EcomClients,
  EcomOrders,
  EcomStaffMembers,
} from './ecom.tables.js';

/** Vertical ecom (tienda + citas). Panel del vendedor (seller_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    // Las rutas específicas antes que /:sellerId.
    OwnedCrudController({
      path: 'clients/ecom/orders',
      crud: EcomOrders,
      operations: ['list', 'update', 'remove'],
    }),
    OwnedCrudController({
      path: 'clients/ecom/appointments',
      crud: EcomAppointments,
    }),
    OwnedCrudController({
      path: 'clients/ecom/clients',
      crud: EcomClients,
    }),
    OwnedCrudController({ path: 'clients/ecom/staff', crud: EcomStaffMembers }),
    EcomPublicController,
  ],
  providers: [
    EcomOrders,
    EcomAppointments,
    EcomClients,
    EcomStaffMembers,
    EcomPublicService,
  ],
})
export class ClientsEcomModule {}
