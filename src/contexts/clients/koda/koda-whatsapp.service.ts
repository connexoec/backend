import { Inject, Injectable, Logger } from '@nestjs/common';
import type { KodaProspecto } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import {
  AUTH_USERS_REPOSITORY,
  type AuthUsersRepository,
} from '../auth/auth-users.repository.js';
import {
  CLIENTS_PASSWORD_HASHER,
  type PasswordHasher,
} from '../auth/password-hasher.js';
import {
  KodaConfig,
  type KodaWhatsappConfig,
  whatsappConfigured,
} from './koda.config.js';
import {
  KodaRepository,
  KodaRuleError,
  type Reservado,
} from './koda.repository.js';
import {
  KODA_INBOX,
  type KodaInbox,
  KodaInboxError,
} from './koda-inbox.client.js';
import type { BridgeResult } from './koda-intake.service.js';
import {
  correoInterno,
  fechaCorta,
  type Json,
  nombreCorto,
  normalizar,
  paraVariable,
  textoAleatorio,
  UUID_RE,
  WHATSAPP_RE,
} from './koda-text.js';
import {
  explicarMeta,
  MetaError,
  SIN_VARIABLE,
  WHATSAPP_API,
  type WhatsappApi,
} from './meta-whatsapp.client.js';

const MAX_POR_LLAMADA = 50;
const CONCURRENCIA = 3;
const CONTACTADOS = ['wa_enviado', 'aceptado', 'declinado', 'vencido'];
const PAYLOAD_RE = /^koda:(si|luego|seguir|reactivar):([0-9a-f]{32})$/;
const ALFABETO_CLAVE =
  'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Solo si es TODO el mensaje: «no sé de qué se trata» no es una baja.
const BAJA_RE =
  /^(stop|baja|bajas|no( gracias| quiero| me interesa)?|ya no|no (me )?(molesten|escriban|escribas|contacten|llamen)( mas)?|cancelar|salir|darme de baja|dejar de recibir|desuscribir|eliminar)( gracias| por favor)?$/;
const ERRORES_DE_FORMATO = new Set([132000, 132012]);
const NOMBRES_ALTERNATIVOS = [
  '',
  'nombre',
  'name',
  'customer_name',
  'nombre_cliente',
  'cliente',
];
const PROPUESTA_VENCIDA =
  'Esa propuesta ya venció y por privacidad borramos los datos de preparación. Con gusto te preparamos otra: escríbenos por aquí y la armamos. 🙌';
const MAX_BYTES_ARCHIVO = 15 * 1024 * 1024;
const MAX_TEXTO_RESPUESTA = 4096;

interface WaMsg {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  interactive?: { button_reply?: { id?: string; title?: string } };
  context?: { id?: string };
}
interface WaStatus {
  id?: string;
  status?: string;
  errors?: {
    code?: number;
    title?: string;
    message?: string;
    error_data?: { details?: string };
  }[];
}
/** Lo que pasó con un negocio, redactado para Discord (lo publica el webhook de Vercel). */
interface Evento {
  msg_id: string | null;
  tipo: string;
  clave: string;
  texto: string;
}
type AccionBoton = 'si' | 'luego' | 'seguir' | 'reactivar';

const ok = (body: Json): BridgeResult => ({ status: 200, body });
const err = (
  status: number,
  error: string,
  extra: Json = {},
): BridgeResult => ({ status, body: { error, ...extra } });
const negocioDe = (f: { negocio: unknown }) => (f.negocio ?? {}) as Json;
const nombreDe = (f: KodaProspecto) =>
  String(negocioDe(f).nombre ?? f.username ?? 'Un negocio').trim() ||
  'Un negocio';
const iso = (d: Date | string | null | undefined) =>
  d ? new Date(d).toISOString() : null;

async function enParalelo<T>(
  items: T[],
  n: number,
  fn: (x: T) => Promise<void>,
) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

function leerBoton(
  m: WaMsg,
): { accion: AccionBoton; token: string | null } | null {
  const payload = m.button?.payload ?? m.interactive?.button_reply?.id ?? '';
  const p = PAYLOAD_RE.exec(payload);
  if (p) return { accion: p[1] as AccionBoton, token: p[2] };
  const t = normalizar(
    m.button?.text ?? m.interactive?.button_reply?.title ?? '',
  );
  if (/enviar demo|^si\b/.test(t)) return { accion: 'si', token: null };
  if (/mas tarde|no gracias/.test(t)) return { accion: 'luego', token: null };
  if (/quiero seguir/.test(t)) return { accion: 'seguir', token: null };
  if (/reactivar/.test(t)) return { accion: 'reactivar', token: null };
  return null;
}

/** Solo lo del número de Connexo: jamás se reenvía a KODA el chat de otro número. */
function soloMiNumero(payload: unknown, phoneId: string): Json | null {
  if (!phoneId) return null;
  const p = (payload ?? {}) as Json;
  const entry: Json[] = [];
  for (const e of Array.isArray(p.entry) ? (p.entry as Json[]) : []) {
    const changes = (
      Array.isArray(e?.changes) ? (e.changes as Json[]) : []
    ).filter(
      (ch) => String(ch?.value?.metadata?.phone_number_id ?? '') === phoneId,
    );
    if (changes.length) entry.push({ ...e, changes });
  }
  return entry.length ? { ...p, entry } : null;
}

/**
 * Port de la Edge Function kodaWhatsApp (fase 4 y 5 del puente KODA): saludo
 * por plantilla de Meta, respuestas de botones, bajas, ciclo diario y bandeja.
 */
@Injectable()
export class KodaWhatsappService {
  private readonly logger = new Logger('kodaWhatsApp');
  /** Formato de variable que aceptó Meta (se recuerda mientras viva el proceso). */
  private formatoQueFunciona: string | null = null;

  constructor(
    private readonly db: ClientsPrismaService,
    private readonly repo: KodaRepository,
    private readonly config: KodaConfig,
    @Inject(WHATSAPP_API) private readonly meta: WhatsappApi,
    @Inject(KODA_INBOX) private readonly inbox: KodaInbox,
    @Inject(AUTH_USERS_REPOSITORY) private readonly users: AuthUsersRepository,
    @Inject(CLIENTS_PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {}

  async handle(body: Json): Promise<BridgeResult> {
    switch (body.action) {
      case 'cupo':
        return ok({ ok: true, ...(await this.cupo(this.config.whatsapp())) });
      case 'enviar':
        return this.enviar(body);
      case 'webhook':
        return this.webhook(body);
      case 'suscribir':
        return this.suscribir(body);
      case 'ciclo':
        return this.ciclo(body);
      case 'responder':
        return this.responder(body);
      case 'media':
        return this.media(body);
      case 'historial_saludos':
        return this.historialSaludos();
      default:
        return err(400, 'Acción desconocida.');
    }
  }

  private async cupo(c: KodaWhatsappConfig) {
    return {
      ...(await this.repo.cupo(c.limite)),
      configurado: whatsappConfigured(c),
    };
  }

  // ── Plantillas ─────────────────────────────────────────────────────────────
  private cuerpoPlantilla(
    c: KodaWhatsappConfig,
    to: string,
    nombre: string,
    token: string,
    paramNombre: string,
    sinVariable = false,
  ): Json {
    const param: Json = {
      type: 'text',
      text: paraVariable(nombreCorto(nombre)) || 'amigo',
    };
    if (paramNombre) param.parameter_name = paramNombre;
    return {
      to,
      type: 'template',
      template: {
        name: c.plantilla,
        language: { code: c.idioma },
        components: [
          {
            type: 'header',
            parameters: [{ type: 'image', image: { link: c.imagen } }],
          },
          ...(sinVariable ? [] : [{ type: 'body', parameters: [param] }]),
          // El token en el botón asocia la respuesta a ESTA invitación, no a un teléfono.
          {
            type: 'button',
            sub_type: 'quick_reply',
            index: '0',
            parameters: [{ type: 'payload', payload: `koda:si:${token}` }],
          },
          {
            type: 'button',
            sub_type: 'quick_reply',
            index: '1',
            parameters: [{ type: 'payload', payload: `koda:luego:${token}` }],
          },
        ],
      },
    };
  }

  /** La variable puede ser posicional o con nombre: se prueban los formatos comunes. */
  private async enviarPlantilla(
    c: KodaWhatsappConfig,
    to: string,
    nombre: string,
    token: string,
    sinVariable = false,
  ) {
    if (sinVariable)
      return this.meta.send(
        c,
        this.cuerpoPlantilla(c, to, nombre, token, '', true),
      );
    const orden = [
      c.paramNombre || (this.formatoQueFunciona ?? ''),
      ...NOMBRES_ALTERNATIVOS,
    ].filter((x, i, a) => a.indexOf(x) === i);
    let ultimo: MetaError | null = null;
    for (const paramNombre of orden) {
      try {
        const id = await this.meta.send(
          c,
          this.cuerpoPlantilla(c, to, nombre, token, paramNombre),
        );
        if (this.formatoQueFunciona !== paramNombre) {
          this.formatoQueFunciona = paramNombre;
          this.logger.log(
            `la variable de la plantilla es ${paramNombre ? `con nombre «${paramNombre}»` : 'posicional'}`,
          );
        }
        return id;
      } catch (e) {
        if (e instanceof MetaError && e.message === SIN_VARIABLE) throw e;
        if (
          e instanceof MetaError &&
          e.code !== null &&
          ERRORES_DE_FORMATO.has(e.code)
        ) {
          ultimo = e;
          continue;
        }
        throw e;
      }
    }
    throw (
      ultimo ?? new MetaError('No se pudo enviar la plantilla.', null, false)
    );
  }

  private enviarTexto(c: KodaWhatsappConfig, to: string, cuerpo: string) {
    return this.meta.send(c, {
      to,
      type: 'text',
      text: { body: cuerpo, preview_url: true },
    });
  }

  private enviarAviso(
    c: KodaWhatsappConfig,
    to: string,
    plantilla: string,
    variables: string[],
    payloads: string[],
  ) {
    return this.meta.send(c, {
      to,
      type: 'template',
      template: {
        name: plantilla,
        language: { code: c.idioma },
        components: [
          {
            type: 'body',
            parameters: variables.map((t, i) => ({
              type: 'text',
              text: paraVariable(i === 0 ? nombreCorto(t) : t) || '-',
            })),
          },
          ...payloads.map((payload, i) => ({
            type: 'button',
            sub_type: 'quick_reply',
            index: String(i),
            parameters: [{ type: 'payload', payload }],
          })),
        ],
      },
    });
  }

  // ── Acción: enviar ───────────────────────────────────────────────────────
  private async enviar(body: Json): Promise<BridgeResult> {
    const ids = [
      ...new Set(
        (Array.isArray(body.envio_ids)
          ? (body.envio_ids as unknown[])
          : []
        ).filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)),
      ),
    ];
    if (!ids.length) return err(400, 'No elegiste ningún negocio.');
    if (ids.length > MAX_POR_LLAMADA)
      return err(400, `Envía como máximo ${MAX_POR_LLAMADA} por vez.`);
    const sinVariable = body.sin_variable === true;
    const c = this.config.whatsapp();
    if (!whatsappConfigured(c)) {
      return err(
        503,
        'El WhatsApp de Connexo no está configurado (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).',
      );
    }

    const filas = await this.db.kodaProspecto.findMany({
      where: { koda_envio_id: { in: ids } },
    });
    const porEnvio = new Map(filas.map((f) => [f.koda_envio_id, f]));
    const numeros = [
      ...new Set(filas.map((f) => f.whatsapp).filter((x): x is string => !!x)),
    ];
    const libro = numeros.length
      ? await this.db.kodaProspecto.findMany({
          where: { whatsapp: { in: numeros } },
        })
      : [];
    const yaRecibio = (f: KodaProspecto) =>
      libro.find(
        (o) =>
          o.id !== f.id &&
          o.whatsapp === f.whatsapp &&
          (o.wa_enviado_at || o.opt_out || CONTACTADOS.includes(o.estado)),
      );

    const resultados: Json[] = [];
    const aptos: string[] = [];
    const envioDe = new Map<string, string>();
    const yaEnTanda = new Map<string, string>();
    for (const envio of ids) {
      const f = porEnvio.get(envio);
      const omitir = (motivo: string) =>
        resultados.push({ envio_id: envio, resultado: 'omitido', motivo });
      if (!f) { omitir('Ese envío no existe en Connexo.'); continue; } // prettier-ignore
      if (f.estado !== 'aprobado') { omitir(`Está en «${f.estado}»: solo se envía lo aprobado.`); continue; } // prettier-ignore
      if (f.opt_out) { omitir('Pidió no ser contactado.'); continue; } // prettier-ignore
      if (!f.user_id) { omitir('No tiene cuenta borrador.'); continue; } // prettier-ignore
      if (!f.whatsapp || !WHATSAPP_RE.test(f.whatsapp)) { omitir('No tiene un celular de Ecuador válido.'); continue; } // prettier-ignore
      if (f.wa_enviado_at) {
        omitir(
          `Ya recibió el saludo el ${fechaCorta(f.wa_enviado_at)}: no se le vuelve a escribir.`,
        );
        continue;
      }
      const otro = yaRecibio(f);
      if (otro) {
        omitir(
          `Ese celular ya recibió el saludo (como «${negocioDe(otro).nombre ?? 'otro negocio'}»): no se le escribe dos veces.`,
        );
        continue;
      }
      const gemelo = yaEnTanda.get(f.whatsapp);
      if (gemelo) {
        omitir(
          `Tiene el mismo celular que «${gemelo}», que sale en esta misma tanda.`,
        );
        continue;
      }
      if (f.wa_intentos >= 2) { omitir('Ya falló dos veces: revisa el número antes de insistir.'); continue; } // prettier-ignore
      yaEnTanda.set(f.whatsapp, String(negocioDe(f).nombre ?? 'otro negocio'));
      aptos.push(f.id);
      envioDe.set(f.id, envio);
    }

    const reservados: Reservado[] = aptos.length
      ? await this.repo.reclamar(aptos, c.limite)
      : [];
    const reservadoIds = new Set(reservados.map((r) => r.id));
    const sinReservar = aptos.filter((id) => !reservadoIds.has(id));
    if (sinReservar.length) {
      const despues = await this.cupo(c);
      const habiaCupoParaTodos =
        despues.disponibles + reservados.length >= aptos.length;
      for (const id of sinReservar) {
        resultados.push({
          envio_id: envioDe.get(id),
          resultado: 'omitido',
          motivo: habiaCupoParaTodos
            ? 'Su celular ya recibió el saludo (o va en otro envío al mismo tiempo): no se le escribe dos veces.'
            : `Sin cupo: el límite es ${c.limite} cada 24 horas. Se envía mañana.`,
        });
      }
    }

    let abortar: string | null = null;
    const saludos: Json[] = [];
    await enParalelo(reservados, CONCURRENCIA, async (r) => {
      const base = { envio_id: r.koda_envio_id };
      if (abortar) {
        await this.repo.revertir(r.id, abortar);
        resultados.push({ ...base, resultado: 'error', motivo: abortar });
        return;
      }
      try {
        const wamid = await this.enviarPlantilla(
          c,
          r.whatsapp.slice(1),
          r.nombre ?? '',
          r.wa_token,
          sinVariable,
        );
        // Ya salió: aunque no se guarde el id, no se revierte (sería un doble envío).
        await this.db.kodaProspecto
          .update({
            where: { id: r.id },
            data: { wa_message_id: wamid, updated_at: new Date() },
          })
          .catch((e: unknown) =>
            this.logger.error(`no se guardó wa_message_id: ${String(e)}`),
          );
        saludos.push({
          wa_id: r.whatsapp.slice(1),
          wamid,
          nombre: nombreCorto(r.nombre ?? ''),
          plantilla: c.plantilla,
          ts: new Date().toISOString(),
        });
        resultados.push({ ...base, resultado: 'enviado' });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (e instanceof MetaError && e.fatal) abortar = msg;
        await this.repo.revertir(r.id, msg);
        resultados.push({ ...base, resultado: 'error', motivo: msg });
      }
    });

    if (saludos.length) {
      await this.inbox
        .call({ action: 'saludos', items: saludos }, 20_000)
        .catch((e: unknown) =>
          this.logger.error(
            `saludos a la bandeja: ${e instanceof Error ? e.message : String(e)}`,
          ),
        );
    }
    return ok({
      ok: true,
      enviados: resultados.filter((r) => r.resultado === 'enviado').length,
      resultados,
      cupo: await this.cupo(c),
    });
  }

  // ── Acción: webhook ──────────────────────────────────────────────────────
  /** Usuario y clave temporal + enlaces, una sola vez por negocio (reclamo atómico). */
  private async entregarCredenciales(
    c: KodaWhatsappConfig,
    f: KodaProspecto,
  ): Promise<boolean> {
    const { count } = await this.db.kodaProspecto.updateMany({
      where: { id: f.id, wa_credenciales_at: null },
      data: { wa_credenciales_at: new Date() },
    });
    if (count === 0) return false;
    try {
      if (!f.user_id)
        throw new Error('No encontré la cuenta del negocio: sin cuenta');
      const user = await this.users.findById(f.user_id);
      let correo = user?.email;
      if (!correo)
        throw new Error(
          `No encontré la cuenta del negocio: ${user ? 'sin correo' : 'User not found'}`,
        );

      // Borradores viejos con correo interno largo: se cambia por <usuario>@connexoapp.com si está libre.
      if (/@prospectos\.connexoapp\.com$/i.test(correo) && f.username) {
        const nuevo = correoInterno(f.username);
        try {
          if (await this.users.findByEmail(nuevo))
            throw new Error(
              'A user with this email address has already been registered',
            );
          await this.users.updateEmail(f.user_id, nuevo);
          await this.db.profile.updateMany({
            where: { id: f.user_id },
            data: { email: nuevo },
          });
          correo = nuevo;
        } catch (e) {
          this.logger.error(
            `no se pudo renombrar el correo interno: ${e instanceof Error ? e.message : String(e)}`,
          );
        }
      }

      const clave = textoAleatorio(10, ALFABETO_CLAVE);
      await this.users.updatePassword(f.user_id, await this.hasher.hash(clave));
      const nombre = String(negocioDe(f).nombre ?? '').trim();
      const hasta = f.trial_ends_at
        ? ` (hasta el ${fechaCorta(f.trial_ends_at)})`
        : '';
      const texto =
        `¡Genial${nombre ? `, ${nombre}` : ''}! 🎉 Aquí tienes tu demo:\n\n` +
        `🔗 Tu perfil: ${c.sitio}/${f.username}\n\n` +
        `Tu prueba gratis de 7 días ya empezó${hasta}. Para editarlo entra aquí:\n` +
        `👉 ${c.sitio}/auth\n` +
        `Correo de acceso: ${correo}\n` +
        `Clave temporal: ${clave}\n\n` +
        `Cámbiala apenas entres. Si necesitas ayuda, responde a este mensaje y te escribimos.`;
      await this.enviarTexto(c, String(f.whatsapp).slice(1), texto);
      return true;
    } catch (e) {
      await this.db.kodaProspecto.update({
        where: { id: f.id },
        data: {
          wa_credenciales_at: null,
          wa_error:
            `Aceptó, pero no se pudieron entregar las credenciales: ${e instanceof Error ? e.message : String(e)}`.slice(
              0,
              400,
            ),
          updated_at: new Date(),
        },
      });
      throw e;
    }
  }

  private async procesarRespuesta(
    c: KodaWhatsappConfig,
    m: WaMsg,
    out: Evento[],
  ) {
    const from = m.from ?? '';
    if (!/^\d{8,15}$/.test(from)) return;
    const msgId = m.id ?? null;
    const responder = (texto: string) =>
      this.enviarTexto(c, from, texto).catch(() => undefined);

    if (m.type === 'button' || m.type === 'interactive') {
      const b = leerBoton(m);
      if (!b) return;
      let f = b.token
        ? await this.db.kodaProspecto.findFirst({
            where: { wa_token: b.token },
          })
        : null;
      if (!f && m.context?.id)
        f = await this.db.kodaProspecto.findFirst({
          where: { wa_message_id: m.context.id },
        });
      if (!f) {
        // Token válido pero sin negocio: su invitación ya se borró (política de 30 días).
        if (b.token) await responder(PROPUESTA_VENCIDA);
        return;
      }
      if (f.whatsapp !== `+${from}`) return;

      if (b.accion === 'seguir' || b.accion === 'reactivar') {
        let r;
        try {
          r = await this.repo.interes(f.id, b.accion);
        } catch (e) {
          if (!(e instanceof KodaRuleError)) throw e;
          if (/ya venci/i.test(e.message)) await responder(PROPUESTA_VENCIDA);
          this.logger.error(`interés: ${e.message}`);
          return;
        }
        if (r.cambio) {
          await responder(
            '¡Genial! 🎉 Te escribimos en breve para activar tu plan y que no pierdas tu perfil.',
          );
          const fila = r.prospecto;
          out.push({
            msg_id: msgId,
            tipo: b.accion,
            clave: `${b.accion} ${f.id}`,
            texto:
              b.accion === 'seguir'
                ? `💰 **${nombreDe(fila)}** quiere seguir con Connexo (su prueba termina ${fila.trial_ends_at ? `el ${fechaCorta(fila.trial_ends_at)}` : 'pronto'}). Escríbele para activar su plan.`
                : `🔁 **${nombreDe(fila)}** pide reactivar su perfil${fila.suspendido_at ? ` (suspendido el ${fechaCorta(fila.suspendido_at)})` : ''}. Escríbele para activarlo.`,
          });
        }
        return;
      }

      if (b.accion === 'si') {
        if (f.opt_out) return;
        let r;
        try {
          r = await this.repo.aceptar(f.id);
        } catch (e) {
          if (!(e instanceof KodaRuleError)) throw e;
          this.logger.error(`aceptar: ${e.message}`);
          return;
        }
        const fila = r.prospecto;
        const hasta = fila.trial_ends_at
          ? ` Su prueba de 7 días corre hasta el ${fechaCorta(fila.trial_ends_at)}.`
          : '';
        if (!r.ya) {
          out.push({
            msg_id: msgId,
            tipo: 'acepto',
            clave: `aceptó ${f.id}`,
            texto: `✅ **${nombreDe(fila)}** aceptó la demo.${hasta} Perfil: ${c.sitio}/${fila.username}`,
          });
        }
        let entregadas = false;
        try {
          entregadas = await this.entregarCredenciales(c, fila);
        } catch (e) {
          out.push({
            msg_id: r.ya ? msgId : null,
            tipo: 'error',
            clave: `credenciales ${f.id}`,
            texto: `❗ **${nombreDe(fila)}** aceptó, pero NO se pudieron entregar sus credenciales: ${e instanceof Error ? e.message : String(e)}. Meta reintenta solo; si sigue, escríbele a mano.`,
          });
          throw e;
        }
        if (r.ya && entregadas) {
          out.push({
            msg_id: msgId,
            tipo: 'credenciales',
            clave: `credenciales ${f.id}`,
            texto: `📨 Ya se le entregaron sus credenciales a **${nombreDe(fila)}**.`,
          });
        }
        return;
      }

      let r;
      try {
        r = await this.repo.declinar(f.id, false);
      } catch (e) {
        if (!(e instanceof KodaRuleError)) throw e;
        this.logger.error(`declinar: ${e.message}`);
        return;
      }
      if (r.cambio) {
        if (f.estado === 'aceptado') {
          await responder(
            'Entendido. Tu perfil se desactivará cuando termine tu prueba. Si cambias de idea, escríbenos por aquí. 🙌',
          );
          out.push({
            msg_id: msgId,
            tipo: 'no_sigue',
            clave: `no sigue ${f.id}`,
            texto: `👋 **${nombreDe(f)}** no seguirá después de su prueba.`,
          });
        } else {
          await responder(
            '¡Sin problema! 🙌 Cuando quieras ver cómo quedó tu vista previa, solo escríbenos por aquí.',
          );
          out.push({
            msg_id: msgId,
            tipo: 'luego',
            clave: `declinó ${f.id}`,
            texto: `🕐 **${nombreDe(f)}** respondió «Ver más tarde».`,
          });
        }
      }
      return;
    }

    if (m.type === 'text') {
      const crudo = (m.text?.body ?? '').trim();
      const t = normalizar(crudo);
      if (!t || t.length > 40 || !BAJA_RE.test(t)) return;
      const f = await this.db.kodaProspecto.findFirst({
        where: { whatsapp: `+${from}`, wa_enviado_at: { not: null } },
        orderBy: { wa_enviado_at: 'desc' },
      });
      if (!f) return;
      let r;
      try {
        r = await this.repo.declinar(f.id, true);
      } catch (e) {
        if (!(e instanceof KodaRuleError)) throw e;
        this.logger.error(`baja: ${e.message}`);
        return;
      }
      if (r.cambio) {
        await responder(
          'Listo, no te volveremos a escribir. Gracias por tu tiempo. 🙏',
        );
        out.push({
          msg_id: msgId,
          tipo: 'baja',
          clave: `baja ${f.id}`,
          texto: `🚫 **${nombreDe(f)}** pidió no recibir más mensajes («${crudo.slice(0, 40)}»). Quedó como «no contactar».`,
        });
      }
    }
  }

  private async procesarEstado(s: WaStatus, out: Evento[]) {
    if (s.status !== 'failed' || !s.id) return;
    const f = await this.db.kodaProspecto.findFirst({
      where: { wa_message_id: s.id },
    });
    if (!f || f.estado !== 'wa_enviado') return;
    const e = s.errors?.[0] ?? {};
    const x = explicarMeta(
      typeof e.code === 'number' ? e.code : null,
      String(e.error_data?.details ?? e.message ?? e.title ?? 'no se entregó'),
    );
    await this.repo.revertir(f.id, x.texto);
    out.push({
      msg_id: null,
      tipo: 'fallo',
      clave: `falló ${f.id}`,
      texto: `⚠️ El saludo a **${nombreDe(f)}** no se entregó: ${x.texto} Volvió a «aprobado».`,
    });
  }

  /** Reenvía a la bandeja de KODA; devuelve el error solo si conviene que Meta reintente. */
  private async reenviarABandeja(
    c: KodaWhatsappConfig,
    payload: unknown,
  ): Promise<unknown> {
    const filtrado = soloMiNumero(payload, c.phoneId);
    if (!filtrado) return null;
    try {
      await this.inbox.call(
        { action: 'eventos', phone_id: c.phoneId, payload: filtrado },
        15_000,
      );
      return null;
    } catch (e) {
      const status = e instanceof KodaInboxError ? e.status : null;
      this.logger.error(
        `bandeja de KODA: ${e instanceof Error ? e.message : String(e)}`,
      );
      return status !== null && status >= 400 && status < 500 ? null : e;
    }
  }

  private async webhook(body: Json): Promise<BridgeResult> {
    const payload = body.payload as
      | {
          entry?: {
            changes?: {
              value?: { messages?: WaMsg[]; statuses?: WaStatus[] };
            }[];
          }[];
        }
      | undefined;
    const c = this.config.whatsapp();
    const eventos: Evento[] = [];
    let primerError: unknown = null;
    const bandeja = this.reenviarABandeja(c, payload);

    for (const entry of payload?.entry ?? []) {
      for (const ch of entry.changes ?? []) {
        for (const m of ch.value?.messages ?? []) {
          try {
            await this.procesarRespuesta(c, m, eventos);
          } catch (e) {
            primerError ??= e;
            this.logger.error(
              `respuesta: ${e instanceof Error ? e.message : String(e)}`,
            );
          }
        }
        for (const s of ch.value?.statuses ?? []) {
          try {
            await this.procesarEstado(s, eventos);
          } catch (e) {
            primerError ??= e;
            this.logger.error(
              `estado: ${e instanceof Error ? e.message : String(e)}`,
            );
          }
        }
      }
    }
    const errorBandeja = await bandeja;
    if (errorBandeja) primerError ??= errorBandeja;
    const hechos = eventos.map((e) => e.clave);
    if (primerError) {
      return err(
        500,
        primerError instanceof Error
          ? primerError.message
          : JSON.stringify(primerError),
        { hechos, eventos },
      );
    }
    return ok({ ok: true, hechos, eventos });
  }

  // ── Acción: ciclo diario ─────────────────────────────────────────────────
  private async ciclo(body: Json): Promise<BridgeResult> {
    const c = this.config.whatsapp();
    const purgar = body.purgar === true || c.purga;
    const eventos: Evento[] = [];
    const resumen: Json = {};
    const errores: string[] = [];
    const nota = (paso: string, e: unknown) =>
      errores.push(`${paso}: ${e instanceof Error ? e.message : String(e)}`);
    const evento = (tipo: string, texto: string) =>
      eventos.push({ msg_id: null, tipo, clave: tipo, texto });

    try {
      const n = await this.repo.vencerInvitaciones();
      resumen.invitaciones_vencidas = n;
      if (n > 0)
        evento(
          'vencidas',
          `⏳ ${n} invitación(es) de WhatsApp vencieron sin respuesta (7 días).`,
        );
    } catch (e) {
      nota('vencer invitaciones', e);
    }

    if (c.tplRecordatorio && whatsappConfigured(c)) {
      try {
        const enviados: string[] = [];
        const fallos: string[] = [];
        for (const f of await this.repo.reclamarRecordatorios()) {
          try {
            await this.enviarAviso(
              c,
              f.whatsapp.slice(1),
              c.tplRecordatorio,
              [
                f.nombre ?? '',
                f.trial_ends_at ? fechaCorta(f.trial_ends_at) : 'pronto',
              ],
              [`koda:seguir:${f.wa_token}`, `koda:luego:${f.wa_token}`],
            );
            enviados.push(f.nombre ?? 'Un negocio');
          } catch (e) {
            await this.repo.liberarRecordatorio(f.id);
            fallos.push(
              `${f.nombre ?? 'Un negocio'} (${e instanceof Error ? e.message : String(e)})`,
            );
          }
        }
        resumen.recordatorios = {
          enviados: enviados.length,
          fallidos: fallos.length,
        };
        if (enviados.length)
          evento(
            'recordatorios',
            `⏰ Aviso del día 5 enviado a ${enviados.length}: ${enviados.join(', ')}.`,
          );
        if (fallos.length)
          evento(
            'recordatorios_fallo',
            `⚠️ No salió el aviso del día 5 a: ${fallos.join('; ')}. Se reintenta mañana.`,
          );
      } catch (e) {
        nota('recordatorios', e);
      }
    } else {
      resumen.recordatorios = c.tplRecordatorio
        ? 'WhatsApp sin configurar'
        : 'sin plantilla configurada (KODA_WA_TPL_RECORDATORIO)';
    }

    try {
      const filas = await this.repo.suspenderPruebas();
      resumen.pruebas_suspendidas = filas.length;
      const avisados: string[] = [];
      for (const f of filas) {
        if (!c.tplFin || !whatsappConfigured(c) || f.opt_out || !f.whatsapp)
          continue;
        try {
          await this.enviarAviso(
            c,
            f.whatsapp.slice(1),
            c.tplFin,
            [
              f.nombre ?? '',
              f.conserva_hasta ? fechaCorta(f.conserva_hasta) : '30 días',
            ],
            [`koda:reactivar:${f.wa_token}`],
          );
          await this.db.kodaProspecto.update({
            where: { id: f.id },
            data: { wa_fin_aviso_at: new Date() },
          });
          avisados.push(f.nombre ?? 'Un negocio');
        } catch (e) {
          nota(`aviso de fin a ${f.nombre ?? f.id}`, e);
        }
      }
      if (filas.length) {
        evento(
          'suspendidas',
          `🔒 ${filas.length} prueba(s) terminaron y se desactivó el perfil: ${filas.map((f) => f.nombre ?? 'Un negocio').join(', ')}.` +
            ` Sus datos se conservan 30 días.${c.tplFin ? ` Aviso enviado a ${avisados.length}.` : ' (sin aviso: falta la plantilla KODA_WA_TPL_FIN)'}`,
        );
      }
    } catch (e) {
      nota('suspender pruebas', e);
    }

    try {
      const lista = await this.repo.candidatosPurga();
      resumen.cumplen_30_dias = lista.length;
      if (lista.length && !purgar) {
        evento(
          'purga_pendiente',
          `🧹 ${lista.length} negocio(s) ya cumplieron 30 días (${lista
            .map((f) => f.nombre ?? '?')
            .slice(0, 8)
            .join(
              ', ',
            )}). Aún NO se borran: falta activar la purga automática (KODA_WA_PURGA=1).`,
        );
      } else if (lista.length) {
        const borrados: string[] = [];
        for (const f of lista) {
          try {
            if (!(await this.repo.purgar(f.id)).ya)
              borrados.push(f.nombre ?? 'Un negocio');
          } catch (e) {
            nota(`borrar a ${f.nombre ?? f.id}`, e);
          }
        }
        resumen.datos_eliminados = borrados.length;
        if (borrados.length)
          evento(
            'purgados',
            `🧹 Se eliminaron los datos de ${borrados.length} negocio(s) (30 días): ${borrados.join(', ')}.`,
          );
      }
    } catch (e) {
      nota('candidatos de purga', e);
    }

    if (errores.length)
      evento(
        'ciclo_error',
        `❗ El ciclo diario tuvo problemas: ${errores.join(' · ')}`,
      );
    return ok({
      ok: errores.length === 0,
      purga_activa: purgar,
      resumen,
      errores,
      eventos,
      hechos: eventos.map((e) => e.clave),
    });
  }

  // ── Acción: suscribir (la app de Meta recibe los avisos de la WABA) ────────
  private async suscribir(body: Json): Promise<BridgeResult> {
    const c = this.config.whatsapp();
    if (!whatsappConfigured(c))
      return err(503, 'Falta WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID.');
    const ids = (
      Array.isArray(body.waba_ids) ? (body.waba_ids as unknown[]) : []
    )
      .filter((x): x is string => typeof x === 'string' && /^\d{8,20}$/.test(x))
      .slice(0, 5);
    if (!ids.length)
      return err(
        400,
        'Pasa waba_ids: identificadores numéricos de cuentas de WhatsApp Business.',
      );
    const aplicar = body.aplicar === true;
    const nombres = (data: Json) =>
      ((data?.data ?? []) as Json[]).map(
        (a) =>
          a?.whatsapp_business_api_data?.name ??
          a?.name ??
          a?.whatsapp_business_api_data?.id ??
          '?',
      );

    const resultados: Json[] = [];
    for (const id of ids) {
      const info = await this.meta.graph(c, 'GET', `${id}?fields=id,name`);
      const r: Json = {
        waba_id: id,
        nombre: info.data?.name ?? null,
        acceso: info.ok,
      };
      if (!info.ok)
        r.error = String(info.data?.error?.message ?? 'sin acceso').slice(
          0,
          300,
        );
      else {
        const antes = await this.meta.graph(c, 'GET', `${id}/subscribed_apps`);
        r.apps_antes = antes.ok ? nombres(antes.data) : 'no se pudo leer';
        if (aplicar) {
          const post = await this.meta.graph(
            c,
            'POST',
            `${id}/subscribed_apps`,
          );
          r.suscrito = post.ok && post.data?.success === true;
          if (!r.suscrito)
            r.error = String(
              post.data?.error?.message ?? JSON.stringify(post.data),
            ).slice(0, 300);
          const despues = await this.meta.graph(
            c,
            'GET',
            `${id}/subscribed_apps`,
          );
          r.apps_despues = despues.ok
            ? nombres(despues.data)
            : 'no se pudo leer';
        }
      }
      resultados.push(r);
    }
    return ok({ ok: true, aplicado: aplicar, resultados });
  }

  // ── Bandeja de KODA: responder, bajar archivos, historial ─────────────────
  private async responder(body: Json): Promise<BridgeResult> {
    const c = this.config.whatsapp();
    if (!whatsappConfigured(c)) {
      return err(
        503,
        'El WhatsApp de Connexo no está configurado (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).',
      );
    }
    const to =
      typeof body.to === 'string' || typeof body.to === 'number'
        ? String(body.to)
        : '';
    if (!/^\d{8,15}$/.test(to)) return err(400, 'Número inválido.');
    const texto = typeof body.texto === 'string' ? body.texto.trim() : '';
    const tipo = ['image', 'audio', 'video', 'document'].includes(
      body.tipo as string,
    )
      ? (body.tipo as string)
      : 'text';
    const client =
      typeof body.client_id === 'string' &&
      /^[A-Za-z0-9_-]{8,64}$/.test(body.client_id)
        ? body.client_id
        : null;
    const ctx =
      typeof body.context_wamid === 'string' &&
      /^wamid\.[A-Za-z0-9+/=_.-]{4,300}$/.test(body.context_wamid)
        ? body.context_wamid
        : null;

    let contenido: Json;
    if (tipo === 'text') {
      if (!texto) return err(400, 'Escribe un mensaje.');
      if (texto.length > MAX_TEXTO_RESPUESTA)
        return err(
          400,
          `El mensaje supera los ${MAX_TEXTO_RESPUESTA} caracteres de WhatsApp.`,
        );
      contenido = { type: 'text', text: { body: texto, preview_url: true } };
    } else {
      // Solo enlaces firmados del almacenamiento de KODA.
      const link = typeof body.link === 'string' ? body.link : '';
      let origen = '';
      try {
        origen = `${new URL(this.config.inboxUrl).origin}/storage/v1/`;
      } catch {
        origen = '';
      }
      if (!origen || !link.startsWith(origen))
        return err(400, 'El enlace del archivo no es válido.');
      if (texto.length > 1024)
        return err(
          400,
          'El pie del archivo supera los 1024 caracteres de WhatsApp.',
        );
      const nombre =
        typeof body.nombre === 'string'
          ? body.nombre
              .replace(/[\r\n\t\\/]+/g, ' ')
              .trim()
              .slice(0, 120)
          : '';
      const caption = texto ? { caption: texto } : {};
      if (tipo === 'image')
        contenido = { type: 'image', image: { link, ...caption } };
      else if (tipo === 'video')
        contenido = { type: 'video', video: { link, ...caption } };
      else if (tipo === 'audio') contenido = { type: 'audio', audio: { link } };
      else
        contenido = {
          type: 'document',
          document: { link, filename: nombre || 'archivo', ...caption },
        };
    }
    try {
      const wamid = await this.meta.send(c, {
        to,
        ...contenido,
        ...(client ? { biz_opaque_callback_data: client } : {}),
        ...(ctx ? { context: { message_id: ctx } } : {}),
      });
      return ok({ ok: true, wamid });
    } catch (e) {
      if (e instanceof MetaError)
        return err(e.code !== null ? 422 : 502, e.message, {
          codigo: e.code,
          fatal: e.fatal,
        });
      return err(502, e instanceof Error ? e.message : String(e));
    }
  }

  private async media(body: Json): Promise<BridgeResult> {
    const c = this.config.whatsapp();
    if (!whatsappConfigured(c))
      return err(503, 'El WhatsApp de Connexo no está configurado.');
    const id =
      typeof body.media_id === 'string' || typeof body.media_id === 'number'
        ? String(body.media_id)
        : '';
    if (!/^\d{5,30}$/.test(id)) return err(400, 'media_id inválido.');
    const info = await this.meta.graph(c, 'GET', id);
    if (!info.ok) {
      const msg = String(
        info.data?.error?.message ?? 'Meta no encontró el archivo',
      ).slice(0, 200);
      return err(
        404,
        `Meta no entregó el archivo (${msg}). Los archivos duran 30 días.`,
      );
    }
    const url = String(info.data?.url ?? '');
    if (!url.startsWith('https://'))
      return err(502, 'Meta no devolvió un enlace válido.');
    if (Number(info.data?.file_size ?? 0) > MAX_BYTES_ARCHIVO)
      return err(413, 'El archivo supera los 15 MB.');
    try {
      const res = await this.meta.download(c, url);
      if (!res.ok)
        return err(502, `Meta respondió ${res.status} al bajar el archivo.`);
      if (res.bytes.byteLength === 0)
        return err(502, 'El archivo llegó vacío.');
      if (res.bytes.byteLength > MAX_BYTES_ARCHIVO)
        return err(413, 'El archivo supera los 15 MB.');
      return ok({
        ok: true,
        mime: String(info.data?.mime_type ?? res.contentType ?? ''),
        bytes: res.bytes.toString('base64'),
      });
    } catch (e) {
      return err(
        502,
        `No se pudo bajar el archivo: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  private async historialSaludos(): Promise<BridgeResult> {
    const c = this.config.whatsapp();
    const data = await this.db.kodaProspecto.findMany({
      where: { wa_message_id: { not: null }, wa_enviado_at: { not: null } },
      orderBy: { wa_enviado_at: 'desc' },
      take: 500,
    });
    const validos = data.filter(
      (f) => typeof f.whatsapp === 'string' && WHATSAPP_RE.test(f.whatsapp),
    );
    const TEXTO: Record<string, string> = {
      si: '¡Sí, enviar demo!',
      luego: 'Ver más tarde',
      baja: 'Pidió no recibir más mensajes',
    };
    return ok({
      ok: true,
      items: validos.map((f) => ({
        wa_id: String(f.whatsapp).slice(1),
        wamid: f.wa_message_id,
        nombre: nombreCorto(String(negocioDe(f).nombre ?? '')),
        plantilla: c.plantilla,
        ts: iso(f.wa_enviado_at),
      })),
      respuestas: validos
        .filter(
          (f) => f.wa_respuesta && TEXTO[f.wa_respuesta] && f.wa_respuesta_at,
        )
        .map((f) => ({
          wa_id: String(f.whatsapp).slice(1),
          wamid: `hist:${f.id}:${f.wa_respuesta}`,
          texto: TEXTO[f.wa_respuesta as string],
          ts: iso(f.wa_respuesta_at),
        })),
    });
  }
}
