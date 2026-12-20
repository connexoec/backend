import { Module } from '@nestjs/common';
import { PlatformAdminModule } from '../admin/admin.module.js';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { KodaConfig } from './koda.config.js';
import { KodaRepository } from './koda.repository.js';
import { KodaAdminController } from './koda-admin.controller.js';
import { KodaBridgeController } from './koda-bridge.controller.js';
import { HttpKodaInbox, KODA_INBOX } from './koda-inbox.client.js';
import { KodaIntakeService } from './koda-intake.service.js';
import { KodaProfileFiller } from './koda-profile-filler.js';
import { KodaWhatsappService } from './koda-whatsapp.service.js';
import { MetaWhatsappApi, WHATSAPP_API } from './meta-whatsapp.client.js';

/** Puente con KODA (prospección): borradores, WhatsApp de Meta y panel del Super Admin. */
@Module({
  imports: [ClientsAuthModule, PlatformAdminModule],
  controllers: [KodaBridgeController, KodaAdminController],
  providers: [
    KodaConfig,
    KodaRepository,
    KodaProfileFiller,
    KodaIntakeService,
    KodaWhatsappService,
    { provide: WHATSAPP_API, useClass: MetaWhatsappApi },
    { provide: KODA_INBOX, useClass: HttpKodaInbox },
  ],
})
export class ClientsKodaModule {}
