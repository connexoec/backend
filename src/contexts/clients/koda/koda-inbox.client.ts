import { Injectable } from '@nestjs/common';
import { KodaConfig } from './koda.config.js';
import { type Json, VERSION_CONTRATO } from './koda-text.js';

/** Error de una llamada a KODA. `status` = HTTP si KODA respondió (4xx no se reintenta). */
export class KodaInboxError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

/** Puerto hacia la bandeja de KODA (`koda-wa-inbox`). */
export interface KodaInbox {
  call(body: Json, timeoutMs: number): Promise<Json>;
}

export const KODA_INBOX = Symbol('KODA_INBOX');

@Injectable()
export class HttpKodaInbox implements KodaInbox {
  constructor(private readonly config: KodaConfig) {}

  async call(body: Json, timeoutMs: number): Promise<Json> {
    const secret = this.config.bridgeSecret;
    if (!secret) throw new KodaInboxError('Falta KODA_BRIDGE_SECRET.', 400);
    try {
      const res = await fetch(this.config.inboxUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-koda-secret': secret,
        },
        body: JSON.stringify({ v: VERSION_CONTRATO, ...body }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const data = (await res.json().catch(() => ({}))) as Json;
      if (!res.ok)
        throw new KodaInboxError(
          String(data?.error ?? `KODA respondió ${res.status}.`),
          res.status,
        );
      return data;
    } catch (e) {
      if (e instanceof KodaInboxError) throw e;
      const timeout = e instanceof DOMException && e.name === 'TimeoutError';
      throw new KodaInboxError(
        timeout
          ? 'KODA tardó demasiado en responder.'
          : `No se pudo contactar a KODA: ${e instanceof Error ? e.message : String(e)}`,
        null,
      );
    }
  }
}
