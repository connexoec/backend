import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ClientsModule } from './contexts/clients/clients.module.js';
import { SellersModule } from './contexts/sellers/sellers.module.js';
import { AppConfigModule } from './core/config/app-config.module.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthModule } from './core/health/health.module.js';
import { MailModule } from './core/mail/mail.module.js';
import { QueueModule } from './core/queue/queue.module.js';
import { RedisModule } from './core/redis/redis.module.js';
import { StorageModule } from './core/storage/storage.module.js';
import { TimeModule } from './core/time/time.module.js';

@Module({
  imports: [
    AppConfigModule,
    EventEmitterModule.forRoot(),
    TimeModule,
    DatabaseModule,
    RedisModule,
    QueueModule,
    MailModule,
    StorageModule,
    HealthModule,
    ClientsModule,
    SellersModule,
  ],
})
export class AppModule {}
