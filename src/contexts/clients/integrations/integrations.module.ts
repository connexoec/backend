import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { PaymentSecretsService } from '../shared/payment-secrets.service.js';
import { CatalogExtractionService } from './catalog-extraction.service.js';
import {
  CATALOG_VISION_GATEWAY,
  GeminiCatalogVisionGateway,
} from './catalog-vision.gateway.js';
import { IntegrationsController } from './integrations.controller.js';
import { HttpPayphoneGateway, PAYPHONE_GATEWAY } from './payphone.gateway.js';
import { PayphoneService } from './payphone.service.js';

/** Integraciones externas de clients: PayPhone y lectura de catálogos (Gemini). */
@Module({
  imports: [ClientsAuthModule],
  controllers: [IntegrationsController],
  providers: [
    PaymentSecretsService,
    PayphoneService,
    CatalogExtractionService,
    { provide: PAYPHONE_GATEWAY, useClass: HttpPayphoneGateway },
    { provide: CATALOG_VISION_GATEWAY, useClass: GeminiCatalogVisionGateway },
  ],
})
export class ClientsIntegrationsModule {}
