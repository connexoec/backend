import { Module } from '@nestjs/common';
import { PlatformAdminModule } from './admin/admin.module.js';
import { ClientsAnalyticsModule } from './analytics/analytics.module.js';
import { ClientsAuthModule } from './auth/clients-auth.module.js';
import { ClientsChatModule } from './chat/chat.module.js';
import { ClientsBarberModule } from './barber/barber.module.js';
import { ClientsBooksModule } from './books/books.module.js';
import { ClientsContactsModule } from './contacts/contacts.module.js';
import { ClientsEcomModule } from './ecom/ecom.module.js';
import { ClientsGymModule } from './gym/gym.module.js';
import { ClientsHotelModule } from './hotel/hotel.module.js';
import { ClientsIntegrationsModule } from './integrations/integrations.module.js';
import { ClientsKodaModule } from './koda/koda.module.js';
import { ClientsLoyaltyModule } from './loyalty/loyalty.module.js';
import { ClientsPhotoModule } from './photo/photo.module.js';
import { ClientsRealtyModule } from './realty/realty.module.js';
import { ClientsRemindersModule } from './reminders/reminders.module.js';
import { ClientsStageModule } from './stage/stage.module.js';
import { ClientsSublimaModule } from './sublima/sublima.module.js';
import { ClientsGastroModule } from './gastro/gastro.module.js';
import { ClientsLinksModule } from './links/links.module.js';
import { ClientsMonitoringModule } from './monitoring/monitoring.module.js';
import { ClientNotificationsModule } from './notifications/notifications.module.js';
import { ClientProfilesModule } from './profiles/profiles.module.js';
import { ClientsRealtimeModule } from './realtime/realtime.module.js';
import { PaymentSecretsController } from './shared/payment-secrets.controller.js';
import { PaymentSecretsService } from './shared/payment-secrets.service.js';
import { ClientsStorageModule } from './storage/storage.module.js';
import { ClientsTestimonialsModule } from './testimonials/testimonials.module.js';

/**
 * Contexto "clients": reemplaza al proyecto Supabase de la app de perfiles y
 * negocios. Sus rutas viven bajo /clients. Los dominios se agregan por subfase
 * (ver docs/private/PLAN_CLIENTS.md).
 */
@Module({
  imports: [
    ClientsAuthModule,
    PlatformAdminModule,
    ClientsStorageModule,
    ClientProfilesModule,
    ClientNotificationsModule,
    ClientsLinksModule,
    ClientsContactsModule,
    ClientsTestimonialsModule,
    ClientsAnalyticsModule,
    ClientsMonitoringModule,
    ClientsChatModule,
    ClientsRealtimeModule,
    ClientsGastroModule,
    ClientsEcomModule,
    ClientsBarberModule,
    ClientsSublimaModule,
    ClientsRealtyModule,
    ClientsStageModule,
    ClientsGymModule,
    ClientsHotelModule,
    ClientsPhotoModule,
    ClientsBooksModule,
    ClientsLoyaltyModule,
    ClientsRemindersModule,
    ClientsIntegrationsModule,
    ClientsKodaModule,
  ],
  controllers: [PaymentSecretsController],
  providers: [PaymentSecretsService],
})
export class ClientsModule {}
