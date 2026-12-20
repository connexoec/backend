import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import {
  ClientsPushDeliveryService,
  type PushJob,
} from './push-delivery.service.js';

export const CLIENTS_PUSH_QUEUE = 'clients-push';

/** Encola el envío de una push (antes: trigger trg_notifications_push con pg_net). */
export interface PushDispatcher {
  dispatch(job: PushJob): Promise<void>;
}

export const CLIENTS_PUSH_DISPATCHER = Symbol('CLIENTS_PUSH_DISPATCHER');

@Injectable()
export class BullPushDispatcher implements PushDispatcher {
  private readonly logger = new Logger(BullPushDispatcher.name);

  constructor(@InjectQueue(CLIENTS_PUSH_QUEUE) private readonly queue: Queue) {}

  /** Un fallo al encolar nunca impide guardar el aviso in-app. */
  async dispatch(job: PushJob) {
    try {
      await this.queue.add('deliver', job);
    } catch (error) {
      this.logger.warn(`No se pudo encolar la push: ${String(error)}`);
    }
  }
}

@Processor(CLIENTS_PUSH_QUEUE)
export class ClientsPushProcessor extends WorkerHost {
  constructor(private readonly delivery: ClientsPushDeliveryService) {
    super();
  }

  process(job: Job<PushJob>) {
    return this.delivery.deliver(job.data);
  }
}
