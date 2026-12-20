import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { PhotoInsightsService } from './photo-insights.service.js';
import { PhotoOwnerController } from './photo-owner.controller.js';
import { PhotoPublicController } from './photo-public.controller.js';
import { PhotoPublicService } from './photo-public.service.js';
import {
  PhotoBlocks,
  PhotoBookings,
  PhotoGalleries,
  PhotoPackages,
  PhotoQuotes,
  PhotoTeamMembers,
  PhotoWorks,
} from './photo.tables.js';

const TABLES = [
  PhotoWorks,
  PhotoPackages,
  PhotoTeamMembers,
  PhotoBlocks,
  PhotoBookings,
  PhotoQuotes,
  PhotoGalleries,
];

/** Vertical fotografía: panel del estudio (photo_profile_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    PhotoOwnerController,
    OwnedCrudController({ path: 'clients/photo/works', crud: PhotoWorks }),
    OwnedCrudController({
      path: 'clients/photo/packages',
      crud: PhotoPackages,
    }),
    OwnedCrudController({ path: 'clients/photo/team', crud: PhotoTeamMembers }),
    OwnedCrudController({ path: 'clients/photo/blocks', crud: PhotoBlocks }),
    OwnedCrudController({
      path: 'clients/photo/bookings',
      crud: PhotoBookings,
    }),
    OwnedCrudController({ path: 'clients/photo/quotes', crud: PhotoQuotes }),
    OwnedCrudController({
      path: 'clients/photo/galleries',
      crud: PhotoGalleries,
    }),
    PhotoPublicController,
  ],
  providers: [
    ...TABLES,
    BusinessProfileService,
    PhotoPublicService,
    PhotoInsightsService,
  ],
})
export class ClientsPhotoModule {}
