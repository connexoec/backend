import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { GastroOwnerController } from './gastro-owner.controller.js';
import { GastroPublicController } from './gastro-public.controller.js';
import { GastroPublicService } from './gastro-public.service.js';
import { GastroPurchasesService } from './gastro-purchases.service.js';
import {
  GastroClients,
  GastroInventoryItems,
  GastroOrders,
  GastroPurchases,
  GastroReservations,
} from './gastro.tables.js';

/** Vertical gastro (restaurantes; su plantilla pública la reutilizan medical y petcare). */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [GastroOwnerController, GastroPublicController],
  providers: [
    GastroOrders,
    GastroReservations,
    GastroClients,
    GastroInventoryItems,
    GastroPurchases,
    GastroPublicService,
    GastroPurchasesService,
  ],
})
export class ClientsGastroModule {}
