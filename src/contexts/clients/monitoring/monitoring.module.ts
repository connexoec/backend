import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertChannels } from '../../../core/alerts/alert-channels.js';
import type { Env } from '../../../core/config/env.schema.js';
import {
  MAIL_SENDER,
  type MailSender,
} from '../../../core/mail/mail-sender.js';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientErrorsController } from './client-errors.controller.js';
import {
  ADMIN_ALERTS,
  AlertsProcessor,
  CLIENTS_ALERTS_QUEUE,
  ERROR_ALERTS,
  MonitoringService,
} from './monitoring.service.js';

@Module({
  imports: [
    ClientsAuthModule,
    BullModule.registerQueue({ name: CLIENTS_ALERTS_QUEUE }),
  ],
  controllers: [ClientErrorsController],
  providers: [
    MonitoringService,
    AlertsProcessor,
    {
      provide: ERROR_ALERTS,
      inject: [ConfigService, MAIL_SENDER],
      useFactory: (config: ConfigService<Env, true>, mail: MailSender) =>
        new AlertChannels(
          {
            slackWebhookUrl: config.get('SLACK_WEBHOOK_URL', { infer: true }),
            discordWebhookUrl: config.get('DISCORD_WEBHOOK_URL', {
              infer: true,
            }),
            emailTo: config.get('ALERT_EMAIL_TO', { infer: true }),
            emailFrom: config.get('ALERT_EMAIL_FROM', { infer: true }),
          },
          mail,
          'notifyError',
        ),
    },
    {
      provide: ADMIN_ALERTS,
      inject: [ConfigService, MAIL_SENDER],
      useFactory: (config: ConfigService<Env, true>, mail: MailSender) =>
        new AlertChannels(
          {
            slackWebhookUrl: config.get('SLACK_ADMIN_WEBHOOK_URL', {
              infer: true,
            }),
            discordWebhookUrl: config.get('DISCORD_ADMIN_WEBHOOK_URL', {
              infer: true,
            }),
            emailTo: config.get('ADMIN_ALERT_EMAIL_TO', { infer: true }),
            emailFrom: config.get('ADMIN_ALERT_EMAIL_FROM', { infer: true }),
          },
          mail,
          'notifyAdminEvent',
        ),
    },
  ],
})
export class ClientsMonitoringModule {}
