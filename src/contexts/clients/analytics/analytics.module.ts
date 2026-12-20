import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';

/** Visitas y clics del perfil público (profile_events). */
@Module({
  imports: [ClientsAuthModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class ClientsAnalyticsModule {}
