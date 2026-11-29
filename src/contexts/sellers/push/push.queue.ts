import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Job, Queue } from 'bullmq';
import type { NotificationCreatedEvent } from '../notifications/notification.types.js';
import { SellersEvents } from '../shared/sellers.events.js';
import {
  PushDeliveryService,
  type PushableNotification,
} from './push-delivery.service.js';

export const SELLERS_PUSH_QUEUE = 'sellers-push';

/**
 * Encola una push por cada aviso creado (antes: trigger trg_notifications_push
 * con pg_net). Igual que el trigger, un fallo al encolar nunca impide guardar
 * el aviso in-app.
 */
@Injectable()
export class PushEnqueueListener {
  private readonly logger = new Logger(PushEnqueueListener.name);

  constructor(@InjectQueue(SELLERS_PUSH_QUEUE) private readonly queue: Queue) {}

  @OnEvent(SellersEvents.NotificationCreated)
  async onNotificationCreated({
    notification,
  }: NotificationCreatedEvent): Promise<void> {
    const job: PushableNotification = {
      user_id: notification.user_id,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      url: notification.url,
    };
    try {
      await this.queue.add('deliver', job);
    } catch (error) {
      this.logger.warn(`No se pudo encolar la push: ${String(error)}`);
    }
  }
}

@Processor(SELLERS_PUSH_QUEUE)
export class PushProcessor extends WorkerHost {
  constructor(private readonly delivery: PushDeliveryService) {
    super();
  }

  process(job: Job<PushableNotification>) {
    return this.delivery.deliver(job.data);
  }
}
