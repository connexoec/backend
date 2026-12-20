import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientsRealtimeGateway } from './realtime.gateway.js';

/** Tiempo real de clients (antes Supabase Realtime). */
@Module({
  imports: [ClientsAuthModule],
  providers: [ClientsRealtimeGateway],
})
export class ClientsRealtimeModule {}
