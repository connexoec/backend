import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { Env } from '../../../core/config/env.schema.js';
import { AppointmentRemindersService } from './appointment-reminders.service.js';

export const CLIENTS_CRON_QUEUE = 'clients-cron';
const REMINDERS_JOB = 'appointment-reminders';

/**
 * Programa el cron `connexo_appointment_reminders` (`0 * * * *`, antes pg_cron).
 * BullMQ lo ejecuta una sola vez por hora aunque haya varias instancias.
 */
@Injectable()
export class RemindersScheduler implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(CLIENTS_CRON_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onApplicationBootstrap() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    await this.queue.upsertJobScheduler(
      REMINDERS_JOB,
      { pattern: '0 * * * *', tz: 'UTC' },
      { name: REMINDERS_JOB },
    );
  }
}

@Processor(CLIENTS_CRON_QUEUE)
export class ClientsCronProcessor extends WorkerHost {
  constructor(private readonly reminders: AppointmentRemindersService) {
    super();
  }

  async process() {
    return { sent: await this.reminders.run() };
  }
}
