import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { BooksOwnerController } from './books-owner.controller.js';
import { BooksOwnerService } from './books-owner.service.js';
import { BooksPublicController } from './books-public.controller.js';
import { BooksPublicService } from './books-public.service.js';
import {
  BooksEventRsvps,
  BooksEvents,
  BooksGiftcards,
  BooksLists,
  BooksOrders,
  BooksReaders,
  BooksRequests,
  BooksTitles,
  BooksWaitlistEntries,
} from './books.tables.js';

const TABLES = [
  BooksTitles,
  BooksLists,
  BooksEvents,
  BooksEventRsvps,
  BooksGiftcards,
  BooksReaders,
  BooksRequests,
  BooksWaitlistEntries,
  BooksOrders,
];

/** Vertical librería: panel de la tienda (shop_profile_id) y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    BooksOwnerController,
    OwnedCrudController({
      path: 'clients/books/titles',
      crud: BooksTitles,
      bulkCreate: true,
    }),
    OwnedCrudController({ path: 'clients/books/lists', crud: BooksLists }),
    OwnedCrudController({ path: 'clients/books/events', crud: BooksEvents }),
    OwnedCrudController({ path: 'clients/books/rsvps', crud: BooksEventRsvps }),
    OwnedCrudController({
      path: 'clients/books/giftcards',
      crud: BooksGiftcards,
    }),
    OwnedCrudController({ path: 'clients/books/readers', crud: BooksReaders }),
    OwnedCrudController({
      path: 'clients/books/requests',
      crud: BooksRequests,
    }),
    OwnedCrudController({
      path: 'clients/books/waitlist',
      crud: BooksWaitlistEntries,
    }),
    OwnedCrudController({ path: 'clients/books/orders', crud: BooksOrders }),
    BooksPublicController,
  ],
  providers: [
    ...TABLES,
    BusinessProfileService,
    BooksPublicService,
    BooksOwnerService,
  ],
})
export class ClientsBooksModule {}
