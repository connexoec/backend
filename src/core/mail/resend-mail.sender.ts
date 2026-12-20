import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import type { MailMessage, MailSender } from './mail-sender.js';

/**
 * Correo por la API HTTP de Resend. Sin RESEND_API_KEY no envía nada y lo
 * deja en el log (útil en desarrollo).
 */
@Injectable()
export class ResendMailSender implements MailSender {
  private readonly logger = new Logger(ResendMailSender.name);
  private readonly apiKey?: string;
  private readonly from: string;

  constructor(config: ConfigService<Env, true>) {
    this.apiKey = config.get('RESEND_API_KEY', { infer: true });
    this.from = config.get('MAIL_FROM', { infer: true });
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.apiKey) {
      this.logger.warn(
        `RESEND_API_KEY ausente: no se envía "${message.subject}" a ${String(message.to)}`,
      );
      return;
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...message, from: message.from ?? this.from }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      throw new Error(
        `Resend respondió ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
    }
  }
}
