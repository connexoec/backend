import { Injectable } from '@nestjs/common';
import type { KodaWhatsappConfig } from './koda.config.js';
import type { Json } from './koda-text.js';

const TIMEOUT_META_MS = 15_000;

/** Error de la API de Meta. `fatal` = afecta a todos los envíos (token, plantilla…). */
export class MetaError extends Error {
  constructor(
    message: string,
    readonly code: number | null,
    readonly fatal: boolean,
  ) {
    super(message);
  }
}

export const SIN_VARIABLE =
  'La plantilla aprobada NO tiene variable en el cuerpo (su texto dice literalmente «{{}}»): enviarla así saludaría «¡Hola {{}}!». ' +
  'Corrígela en Meta o crea una nueva con {{1}} y pon su nombre en KODA_WA_TEMPLATE.';

/** Mensaje en español para los errores de Meta más comunes. */
export function explicarMeta(
  code: number | null,
  titulo: string,
): { texto: string; fatal: boolean } {
  switch (code) {
    case 190:
      return {
        texto: 'El token de WhatsApp venció o es inválido (WHATSAPP_TOKEN).',
        fatal: true,
      };
    case 10:
    case 200:
    case 3:
      return {
        texto: 'El token no tiene permiso para enviar mensajes de WhatsApp.',
        fatal: true,
      };
    case 131030:
      return {
        texto:
          'Ese número no está en la lista permitida (la cuenta de WhatsApp sigue en modo prueba).',
        fatal: false,
      };
    case 131026:
      return {
        texto: 'Ese número no tiene WhatsApp o no puede recibir el mensaje.',
        fatal: false,
      };
    case 131049:
      return {
        texto:
          'Meta frenó este mensaje de marketing (límite de frecuencia/calidad para ese número).',
        fatal: false,
      };
    case 131047:
      return {
        texto:
          'Pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp solo permite enviarle una plantilla aprobada.',
        fatal: false,
      };
    case 131051:
      return { texto: 'Tipo de mensaje no compatible.', fatal: false };
    case 131053:
      return { texto: 'Meta no pudo procesar el archivo.', fatal: false };
    case 131048:
    case 130429:
    case 131056:
      return {
        texto:
          'Meta pide bajar el ritmo de envío (límite de velocidad). Reintenta más tarde.',
        fatal: false,
      };
    case 132000:
    case 132012:
    case 132005:
    case 132007:
      if (/expected number of params \(0\)/i.test(titulo))
        return { texto: SIN_VARIABLE, fatal: true };
      return {
        texto: `La plantilla no coincide con lo que se envía (${titulo}). Revisa KODA_WA_BODY_PARAM_NAME y KODA_WA_LANG.`,
        fatal: true,
      };
    case 132001:
      return {
        texto:
          'La plantilla no existe con ese nombre o idioma (KODA_WA_TEMPLATE / KODA_WA_LANG).',
        fatal: true,
      };
    case 132015:
    case 132016:
      return {
        texto: 'La plantilla está pausada o deshabilitada en Meta.',
        fatal: true,
      };
    case 133010:
      return {
        texto: 'El número emisor no está registrado en WhatsApp Cloud API.',
        fatal: true,
      };
    default:
      return { texto: `Meta ${code ?? '?'}: ${titulo}`, fatal: false };
  }
}

/** Puerto hacia WhatsApp Cloud API (reemplazable en tests). */
export interface WhatsappApi {
  /** POST /{phoneId}/messages → id del mensaje (wamid). Lanza MetaError. */
  send(c: KodaWhatsappConfig, cuerpo: Json): Promise<string>;
  /** Llamada genérica a Graph (suscripciones, info de archivos). */
  graph(
    c: KodaWhatsappConfig,
    metodo: 'GET' | 'POST',
    ruta: string,
  ): Promise<{ ok: boolean; data: Json }>;
  /** Baja un archivo de Meta con el token. */
  download(
    c: KodaWhatsappConfig,
    url: string,
  ): Promise<{
    ok: boolean;
    status: number;
    bytes: Buffer;
    contentType: string | null;
  }>;
}

export const WHATSAPP_API = Symbol('WHATSAPP_API');

@Injectable()
export class MetaWhatsappApi implements WhatsappApi {
  async send(c: KodaWhatsappConfig, cuerpo: Json): Promise<string> {
    try {
      const res = await fetch(
        `https://graph.facebook.com/${c.version}/${c.phoneId}/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${c.token}`,
          },
          body: JSON.stringify({ messaging_product: 'whatsapp', ...cuerpo }),
          signal: AbortSignal.timeout(TIMEOUT_META_MS),
        },
      );
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok || data?.error) {
        const e = (data?.error ?? {}) as Json;
        const code = typeof e.code === 'number' ? e.code : null;
        const detalle =
          e.error_data?.details ?? e.message ?? `HTTP ${res.status}`;
        const x = explicarMeta(code, String(detalle));
        throw new MetaError(x.texto, code, x.fatal);
      }
      const id = data?.messages?.[0]?.id;
      if (typeof id !== 'string')
        throw new MetaError('Meta no devolvió el id del mensaje.', null, false);
      return id;
    } catch (e) {
      if (e instanceof MetaError) throw e;
      if (
        e instanceof DOMException &&
        (e.name === 'TimeoutError' || e.name === 'AbortError')
      ) {
        throw new MetaError('Meta tardó demasiado en responder.', null, false);
      }
      throw new MetaError(
        `No se pudo contactar a Meta: ${e instanceof Error ? e.message : String(e)}`,
        null,
        false,
      );
    }
  }

  async graph(c: KodaWhatsappConfig, metodo: 'GET' | 'POST', ruta: string) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/${c.version}/${ruta}`,
        {
          method: metodo,
          headers: { Authorization: `Bearer ${c.token}` },
          signal: AbortSignal.timeout(TIMEOUT_META_MS),
        },
      );
      const data = (await res.json().catch(() => ({}))) as Json;
      return { ok: res.ok && !data?.error, data };
    } catch (e) {
      return {
        ok: false,
        data: {
          error: { message: e instanceof Error ? e.message : String(e) },
        },
      };
    }
  }

  async download(c: KodaWhatsappConfig, url: string) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${c.token}` },
      signal: AbortSignal.timeout(45_000),
    });
    const bytes = res.ok
      ? Buffer.from(await res.arrayBuffer())
      : Buffer.alloc(0);
    return {
      ok: res.ok,
      status: res.status,
      bytes,
      contentType: res.headers.get('content-type'),
    };
  }
}
