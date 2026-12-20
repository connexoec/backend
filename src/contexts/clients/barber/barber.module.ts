import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { BarberPublicController } from './barber-public.controller.js';
import { BarberPublicService } from './barber-public.service.js';
import {
  BarberClients,
  BarberReservations,
  BarberStaffMembers,
} from './barber.tables.js';

/** Vertical barbería: panel del barbero (barber_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    OwnedCrudController({
      path: 'clients/barber/reservations',
      crud: BarberReservations,
    }),
    OwnedCrudController({
      path: 'clients/barber/clients',
      crud: BarberClients,
    }),
    OwnedCrudController({
      path: 'clients/barber/staff',
      crud: BarberStaffMembers,
    }),
    BarberPublicController,
  ],
  providers: [
    BarberReservations,
    BarberClients,
    BarberStaffMembers,
    BarberPublicService,
  ],
})
export class ClientsBarberModule {}
