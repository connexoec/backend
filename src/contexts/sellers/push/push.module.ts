import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { PrismaPushSubscriptionsRepository } from './prisma-push-subscriptions.repository.js';
import { PushDeliveryService } from './push-delivery.service.js';
import { PUSH_SENDER, WebPushSender } from './push-sender.js';
import { PUSH_SUBSCRIPTIONS_REPOSITORY } from './push-subscriptions.repository.js';
import { PushSubscriptionsController } from './push.controller.js';
import {
  PushEnqueueListener,
  PushProcessor,
  SELLERS_PUSH_QUEUE,
} from './push.queue.js';

@Module({
  imports: [
    SellersAuthModule,
    BullModule.registerQueue({ name: SELLERS_PUSH_QUEUE }),
  ],
  controllers: [PushSubscriptionsController],
  providers: [
    PushDeliveryService,
    PushEnqueueListener,
    PushProcessor,
    { provide: PUSH_SENDER, useClass: WebPushSender },
    {
      provide: PUSH_SUBSCRIPTIONS_REPOSITORY,
      useClass: PrismaPushSubscriptionsRepository,
    },
  ],
})
export class PushModule {}
