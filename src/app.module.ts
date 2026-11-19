import { Module } from '@nestjs/common';
import { ClientsModule } from './contexts/clients/clients.module.js';
import { SellersModule } from './contexts/sellers/sellers.module.js';
import { AppConfigModule } from './core/config/app-config.module.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthModule } from './core/health/health.module.js';
import { RedisModule } from './core/redis/redis.module.js';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    RedisModule,
    HealthModule,
    ClientsModule,
    SellersModule,
  ],
})
export class AppModule {}
