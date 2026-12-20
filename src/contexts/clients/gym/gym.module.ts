import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { GymOwnerController } from './gym-owner.controller.js';
import { GymOwnerService } from './gym-owner.service.js';
import { GymPublicController } from './gym-public.controller.js';
import { GymPublicService } from './gym-public.service.js';
import {
  GymBookings,
  GymCheckins,
  GymClasses,
  GymCoaches,
  GymLeads,
  GymMembers,
  GymPlans,
} from './gym.tables.js';

const TABLES = [
  GymPlans,
  GymClasses,
  GymCoaches,
  GymBookings,
  GymLeads,
  GymMembers,
  GymCheckins,
];

/** Vertical gimnasio: panel del dueño (gym_profile_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    // Rutas fijas del dueño antes que /clients/gym/:gymId.
    GymOwnerController,
    OwnedCrudController({ path: 'clients/gym/plans', crud: GymPlans }),
    OwnedCrudController({
      path: 'clients/gym/classes',
      crud: GymClasses,
      bulkCreate: true,
    }),
    OwnedCrudController({ path: 'clients/gym/coaches', crud: GymCoaches }),
    OwnedCrudController({ path: 'clients/gym/bookings', crud: GymBookings }),
    OwnedCrudController({ path: 'clients/gym/leads', crud: GymLeads }),
    OwnedCrudController({ path: 'clients/gym/members', crud: GymMembers }),
    OwnedCrudController({ path: 'clients/gym/checkins', crud: GymCheckins }),
    GymPublicController,
  ],
  providers: [
    ...TABLES,
    BusinessProfileService,
    GymPublicService,
    GymOwnerService,
  ],
})
export class ClientsGymModule {}
