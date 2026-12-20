import { Logger } from '@nestjs/common';
import type { MailSender } from '../mail/mail-sender.js';

/**
 * Un aviso de monitoreo ya formateado para cada canal (cada uno tiene su
 * propio formato: Slack texto con *negrita*, Discord embed o texto, correo HTML).
 */
export interface AlertMessage {
  slack?: { text: string };
  discord?: { content?: string; embeds?: unknown[] };
  email?: { subject: string; html: string };
}

export interface AlertChannelsConfig {
  slackWebhookUrl?: string;
  discordWebhookUrl?: string;
  emailTo?: string;
  emailFrom: string;
}

export type ChannelResults = Record<string, string>;

/**
 * Envía un AlertMessage a los canales configurados. Un canal que falla no
 * frena a los demás: el resultado de cada uno va al log, como en las Edge Functions.
 */
export class AlertChannels {
  private readonly logger: Logger;

  constructor(
    private readonly config: AlertChannelsConfig,
    private readonly mail: MailSender,
    name: string,
  ) {
    this.logger = new Logger(name);
  }

  get isConfigured(): boolean {
    return !!(
      this.config.slackWebhookUrl ||
      this.config.discordWebhookUrl ||
      this.recipients().length
    );
  }

  async send(message: AlertMessage): Promise<ChannelResults> {
    const results: ChannelResults = {};
    if (this.config.slackWebhookUrl && message.slack) {
      results.slack = await this.post(
        this.config.slackWebhookUrl,
        message.slack,
      );
    }
    if (this.config.discordWebhookUrl && message.discord) {
      results.discord = await this.post(
        this.config.discordWebhookUrl,
        message.discord,
      );
    }
    const to = this.recipients();
    if (to.length && message.email) {
      try {
        await this.mail.send({
          from: this.config.emailFrom,
          to,
          ...message.email,
        });
        results.email = 'ok';
      } catch (error) {
        results.email = `err ${String(error).slice(0, 120)}`;
      }
    }
    if (Object.keys(results).length === 0)
      this.logger.warn('Ningún canal configurado.');
    else this.logger.log(JSON.stringify(results));
    return results;
  }

  private recipients() {
    return (this.config.emailTo ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  private async post(url: string, body: unknown): Promise<string> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok ? 'ok' : `http ${res.status}`;
    } catch (error) {
      return `err ${String(error).slice(0, 120)}`;
    }
  }
}

/** Texto de un valor: igual que String() para primitivos; los objetos, en JSON. */
export function asText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value as string | number | boolean | bigint);
}

/** Recorta con "…" como el `clip` de las Edge Functions. */
export function clip(value: unknown, max: number): string {
  const s = asText(value);
  return s.length > max ? s.slice(0, max) + '…' : s;
}
