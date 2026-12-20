import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { AppointmentRemindersService } from './appointment-reminders.service.js';
import {
  CLIENTS_CRON_QUEUE,
  ClientsCronProcessor,
  RemindersScheduler,
} from './reminders.queue.js';

/** Recordatorios de citas a los dueños (cron horario). */
@Module({
  imports: [
    ClientNotificationsModule,
    BullModule.registerQueue({ name: CLIENTS_CRON_QUEUE }),
  ],
  providers: [
    AppointmentRemindersService,
    RemindersScheduler,
    ClientsCronProcessor,
  ],
  exports: [AppointmentRemindersService],
})
export class ClientsRemindersModule {}
