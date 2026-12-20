import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../core/config/env.schema.js';
import { WebPushSender } from '../../../core/push/web-push.sender.js';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientProfilesModule } from '../profiles/profiles.module.js';
import { ClientNotificationsController } from './notifications.controller.js';
import {
  CLIENT_NOTIFICATIONS_REPOSITORY,
  PrismaClientNotificationsRepository,
} from './notifications.repository.js';
import { ClientNotificationsService } from './notifications.service.js';
import {
  CLIENTS_PUSH_SENDER,
  ClientsPushDeliveryService,
} from './push-delivery.service.js';
import { PushDevicesService } from './push-devices.service.js';
import {
  CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY,
  PrismaClientPushSubscriptionsRepository,
} from './push-subscriptions.repository.js';
import {
  BullPushDispatcher,
  CLIENTS_PUSH_DISPATCHER,
  CLIENTS_PUSH_QUEUE,
  ClientsPushProcessor,
} from './push.queue.js';

/** Avisos in-app y push de clients. Lo usan los demás dominios vía notifyOwner. */
@Module({
  imports: [
    ClientsAuthModule,
    ClientProfilesModule,
    BullModule.registerQueue({ name: CLIENTS_PUSH_QUEUE }),
  ],
  controllers: [ClientNotificationsController],
  providers: [
    ClientNotificationsService,
    PushDevicesService,
    ClientsPushDeliveryService,
    ClientsPushProcessor,
    { provide: CLIENTS_PUSH_DISPATCHER, useClass: BullPushDispatcher },
    {
      provide: CLIENT_NOTIFICATIONS_REPOSITORY,
      useClass: PrismaClientNotificationsRepository,
    },
    {
      provide: CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY,
      useClass: PrismaClientPushSubscriptionsRepository,
    },
    {
      provide: CLIENTS_PUSH_SENDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new WebPushSender({
          subject: config.get('CLIENTS_VAPID_SUBJECT', { infer: true }),
          publicKey: config.get('CLIENTS_VAPID_PUBLIC_KEY', { infer: true }),
          privateKey: config.get('CLIENTS_VAPID_PRIVATE_KEY', { infer: true }),
        }),
    },
  ],
  exports: [ClientNotificationsService],
})
export class ClientNotificationsModule {}
