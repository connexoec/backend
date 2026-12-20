import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { HotelPublicController } from './hotel-public.controller.js';
import { HotelPublicService } from './hotel-public.service.js';
import {
  HotelBlocks,
  HotelBookings,
  HotelGuests,
  HotelRates,
  HotelRooms,
  HotelServices,
} from './hotel.tables.js';

/** Vertical hotel: panel del hotel (hotel_profile_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    OwnedCrudController({ path: 'clients/hotel/rooms', crud: HotelRooms }),
    OwnedCrudController({
      path: 'clients/hotel/services',
      crud: HotelServices,
    }),
    OwnedCrudController({ path: 'clients/hotel/rates', crud: HotelRates }),
    OwnedCrudController({ path: 'clients/hotel/blocks', crud: HotelBlocks }),
    OwnedCrudController({ path: 'clients/hotel/guests', crud: HotelGuests }),
    OwnedCrudController({
      path: 'clients/hotel/bookings',
      crud: HotelBookings,
    }),
    HotelPublicController,
  ],
  providers: [
    HotelRooms,
    HotelServices,
    HotelRates,
    HotelBlocks,
    HotelGuests,
    HotelBookings,
    BusinessProfileService,
    HotelPublicService,
  ],
})
export class ClientsHotelModule {}
