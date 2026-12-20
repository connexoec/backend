import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../core/config/env.schema.js';

export interface KodaWhatsappConfig {
  token: string;
  phoneId: string;
  version: string;
  plantilla: string;
  idioma: string;
  paramNombre: string;
  imagen: string;
  sitio: string;
  limite: number;
  tplRecordatorio: string;
  tplFin: string;
  purga: boolean;
}

/** Configuración del puente KODA (antes `Deno.env` de las Edge Functions). */
@Injectable()
export class KodaConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get bridgeSecret(): string {
    return this.config.get('KODA_BRIDGE_SECRET', { infer: true }) ?? '';
  }

  get inboxUrl(): string {
    return this.config.get('KODA_INBOX_URL', { infer: true });
  }

  whatsapp(): KodaWhatsappConfig {
    const sitio = this.config
      .get('KODA_WA_SITE_URL', { infer: true })
      .replace(/\/+$/, '');
    const limite = this.config.get('KODA_WA_DAILY_LIMIT', { infer: true });
    return {
      token: this.config.get('WHATSAPP_TOKEN', { infer: true }) ?? '',
      phoneId:
        this.config.get('WHATSAPP_PHONE_NUMBER_ID', { infer: true }) ?? '',
      version: this.config.get('WHATSAPP_GRAPH_VERSION', { infer: true }),
      plantilla: this.config.get('KODA_WA_TEMPLATE', { infer: true }),
      idioma: this.config.get('KODA_WA_LANG', { infer: true }),
      paramNombre: this.config.get('KODA_WA_BODY_PARAM_NAME', { infer: true }),
      imagen:
        this.config.get('KODA_WA_HEADER_IMAGE_URL', { infer: true }) ??
        `${sitio}/koda-saludo.jpg`,
      sitio,
      limite: Math.min(
        Math.max(Number.isFinite(limite) ? Math.trunc(limite) : 50, 1),
        250,
      ),
      tplRecordatorio: this.config.get('KODA_WA_TPL_RECORDATORIO', {
        infer: true,
      }),
      tplFin: this.config.get('KODA_WA_TPL_FIN', { infer: true }),
      purga: this.config.get('KODA_WA_PURGA', { infer: true }) === '1',
    };
  }
}

export const whatsappConfigured = (c: KodaWhatsappConfig) =>
  !!c.token && !!c.phoneId;
