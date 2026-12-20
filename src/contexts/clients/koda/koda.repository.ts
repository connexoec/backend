import { Injectable } from '@nestjs/common';
import {
  type KodaProspecto,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

/** RAISE EXCEPTION de las funciones SQL de KODA (regla de negocio, código P0001). */
export class KodaRuleError extends Error {}

type Tx = Prisma.TransactionClient;

export interface Reservado {
  id: string;
  koda_envio_id: string;
  whatsapp: string;
  nombre: string | null;
  wa_token: string;
}

const ESTADOS = [
  'borrador',
  'aprobado',
  'wa_enviado',
  'aceptado',
  'declinado',
  'vencido',
  'descartado',
  'sin_plantilla',
];
const PASOS_ADMIN: Record<string, string[]> = {
  borrador: ['aprobado', 'descartado'],
  aprobado: ['borrador', 'wa_enviado', 'descartado'],
  wa_enviado: ['aceptado', 'declinado', 'vencido', 'descartado'],
  vencido: ['aprobado', 'descartado'],
  declinado: ['descartado'],
  descartado: ['borrador'],
  sin_plantilla: ['descartado'],
};

/** Tablas del borrador que borra la purga de 30 días (koda_ciclo_purgar). */
const PURGA: [string, string][] = [
  ['sublima_products', 'factory_profile_id'],
  ['barber_staff', 'barber_id'],
  ['ecom_staff', 'seller_id'],
  ['realty_agents', 'agency_profile_id'],
  ['realty_properties', 'agency_profile_id'],
  ['gym_coaches', 'gym_profile_id'],
  ['gym_plans', 'gym_profile_id'],
  ['gym_classes', 'gym_profile_id'],
  ['hotel_rooms', 'hotel_profile_id'],
  ['hotel_services', 'hotel_profile_id'],
  ['links', '"userId"'],
];

/** Port de las funciones SQL `koda_*` y `admin_koda_*` (mismo SQL, mismas transacciones). */
@Injectable()
export class KodaRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  private async lock(tx: Tx, id: string): Promise<KodaProspecto> {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.koda_prospectos WHERE id = ${id}::uuid FOR UPDATE`;
    if (!row) throw new KodaRuleError('Ese prospecto no existe');
    return tx.kodaProspecto.findUniqueOrThrow({ where: { id } });
  }

  /** Activa el perfil y arranca la prueba de 7 días sin pisar a quien ya paga. */
  private startTrial(tx: Tx, userId: string, ahora: Date) {
    return Promise.all([
      tx.profile.updateMany({
        where: { id: userId },
        data: { is_active: true },
      }),
      tx.$executeRaw`
        INSERT INTO public.subscriptions (user_id, account_status, plan_type, trial_ends_at, source_campaign)
        VALUES (${userId}::uuid, 'trial', 'trial_6m', ${ahora}::timestamptz + interval '7 days', 'koda')
        ON CONFLICT (user_id) DO UPDATE
          SET account_status  = 'trial',
              trial_ends_at   = EXCLUDED.trial_ends_at,
              source_campaign = COALESCE(public.subscriptions.source_campaign, 'koda')
          WHERE public.subscriptions.account_status <> 'active'`,
    ]);
  }

  /** koda_wa_cupo */
  async cupo(limite: number) {
    const lim = Math.min(Math.max(limite, 1), 250);
    const usados = await this.db.kodaProspecto.count({
      where: { wa_enviado_at: { gt: new Date(Date.now() - 24 * 3_600_000) } },
    });
    return { limite: lim, usados, disponibles: Math.max(lim - usados, 0) };
  }

  /** koda_wa_reclamar: reserva atómica de los aprobados que caben en el cupo de 24 h. */
  reclamar(ids: string[], limite: number): Promise<Reservado[]> {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('koda_wa_reclamar'))`;
      const [{ n }] = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM public.koda_prospectos WHERE wa_enviado_at > now() - interval '24 hours'`;
      const cupo = Math.max(Math.min(Math.max(limite, 1), 250) - n, 0);
      if (cupo === 0) return [];
      return tx.$queryRaw<Reservado[]>`
        WITH candidatos AS (
          SELECT DISTINCT ON (k.whatsapp) k.id AS cid, k.created_at AS ccreado
            FROM public.koda_prospectos k
           WHERE k.id = ANY (${ids}::uuid[])
             AND k.estado = 'aprobado' AND NOT k.opt_out AND k.user_id IS NOT NULL
             AND k.whatsapp ~ '^\\+5939[0-9]{8}$' AND k.wa_intentos < 2 AND k.wa_enviado_at IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM public.koda_prospectos o
                WHERE o.whatsapp = k.whatsapp AND o.id <> k.id
                  AND (o.wa_enviado_at IS NOT NULL OR o.opt_out OR o.estado IN ('wa_enviado', 'aceptado', 'declinado', 'vencido')))
           ORDER BY k.whatsapp, k.created_at
        ),
        elegibles AS (
          SELECT k.id AS eid FROM public.koda_prospectos k JOIN candidatos c ON c.cid = k.id
           ORDER BY c.ccreado LIMIT ${cupo} FOR UPDATE OF k
        ),
        reservados AS (
          UPDATE public.koda_prospectos k
             SET estado = 'wa_enviado', wa_enviado_at = now(), wa_token = replace(gen_random_uuid()::text, '-', ''),
                 wa_intentos = k.wa_intentos + 1, wa_message_id = NULL, wa_error = NULL, updated_at = now()
            FROM elegibles e WHERE k.id = e.eid
          RETURNING k.id AS rid, k.koda_envio_id AS rkoda, k.whatsapp AS rwa, (k.negocio->>'nombre') AS rnombre, k.wa_token AS rtoken
        )
        SELECT r.rid::text AS id, r.rkoda::text AS koda_envio_id, r.rwa AS whatsapp, r.rnombre AS nombre, r.rtoken AS wa_token
          FROM reservados r`;
    });
  }

  /** koda_wa_revertir */
  async revertir(id: string, error: string | null) {
    const e = error ?? 'No se pudo enviar';
    await this.db.kodaProspecto.updateMany({
      where: { id, estado: 'wa_enviado' },
      data: {
        estado: 'aprobado',
        wa_enviado_at: null,
        wa_token: null,
        wa_message_id: null,
        wa_error: e.slice(0, 400),
        detalle: 'WhatsApp no salió: ' + (error ?? 'sin detalle').slice(0, 300),
        updated_at: new Date(),
      },
    });
  }

  /** koda_wa_aceptar */
  aceptar(id: string): Promise<{ ya: boolean; prospecto: KodaProspecto }> {
    return this.db.$transaction(async (tx) => {
      const f = await this.lock(tx, id);
      if (f.estado === 'aceptado') return { ya: true, prospecto: f };
      if (f.opt_out)
        throw new KodaRuleError('Este negocio pidió no recibir más mensajes');
      if (!['wa_enviado', 'vencido', 'declinado'].includes(f.estado)) {
        throw new KodaRuleError(`No se puede aceptar desde «${f.estado}»`);
      }
      if (!f.user_id)
        throw new KodaRuleError(
          'Este negocio no tiene cuenta borrador en Connexo',
        );
      const ahora = new Date();
      await this.startTrial(tx, f.user_id, ahora);
      const prospecto = await tx.kodaProspecto.update({
        where: { id },
        data: {
          estado: 'aceptado',
          aceptado_at: ahora,
          trial_ends_at: new Date(ahora.getTime() + 7 * 86_400_000),
          wa_respuesta: 'si',
          wa_respuesta_at: ahora,
          wa_error: null,
          updated_at: ahora,
        },
      });
      return { ya: false, prospecto };
    });
  }

  /** koda_wa_declinar */
  declinar(
    id: string,
    baja: boolean,
  ): Promise<{ cambio: boolean; prospecto: KodaProspecto }> {
    return this.db.$transaction(async (tx) => {
      const f = await this.lock(tx, id);
      const resp = baja ? 'baja' : 'luego';
      const antes = f.wa_respuesta ?? '';
      const cambio = antes !== resp && antes !== 'baja';
      if (!cambio) return { cambio, prospecto: f };
      const prospecto = await tx.kodaProspecto.update({
        where: { id },
        data: {
          estado: ['wa_enviado', 'vencido'].includes(f.estado)
            ? 'declinado'
            : f.estado,
          opt_out: f.opt_out || baja,
          wa_respuesta: resp,
          wa_respuesta_at: new Date(),
          updated_at: new Date(),
        },
      });
      return { cambio, prospecto };
    });
  }

  /** koda_wa_interes ('seguir' | 'reactivar') */
  interes(
    id: string,
    tipo: 'seguir' | 'reactivar',
  ): Promise<{ cambio: boolean; prospecto: KodaProspecto }> {
    return this.db.$transaction(async (tx) => {
      const f = await this.lock(tx, id);
      if (f.opt_out)
        throw new KodaRuleError('Este negocio pidió no recibir más mensajes');
      if (f.purgado_at) throw new KodaRuleError('Esta propuesta ya venció');
      const cambio = f.wa_respuesta !== tipo;
      if (!cambio) return { cambio, prospecto: f };
      const ahora = new Date();
      const prospecto = await tx.kodaProspecto.update({
        where: { id },
        data: {
          wa_respuesta: tipo,
          wa_respuesta_at: ahora,
          interes_at: ahora,
          updated_at: ahora,
        },
      });
      return { cambio, prospecto };
    });
  }

  /** koda_ciclo_vencer_invitaciones */
  async vencerInvitaciones(): Promise<number> {
    const { count } = await this.db.kodaProspecto.updateMany({
      where: {
        estado: 'wa_enviado',
        aceptado_at: null,
        wa_enviado_at: { lt: new Date(Date.now() - 7 * 86_400_000) },
      },
      data: { estado: 'vencido', updated_at: new Date() },
    });
    return count;
  }

  /** koda_ciclo_reclamar_recordatorios: aceptados con 5+ días de prueba que aún no recibieron el aviso. */
  reclamarRecordatorios() {
    return this.db.$queryRaw<
      {
        id: string;
        whatsapp: string;
        nombre: string | null;
        wa_token: string | null;
        trial_ends_at: Date | null;
      }[]
    >`
      WITH elegibles AS (
        SELECT k.id AS eid FROM public.koda_prospectos k JOIN public.subscriptions s ON s.user_id = k.user_id
         WHERE k.estado = 'aceptado' AND NOT k.opt_out AND k.wa_recordatorio_at IS NULL
           AND COALESCE(k.wa_respuesta, '') <> 'seguir' AND k.whatsapp ~ '^\\+5939[0-9]{8}$'
           AND k.aceptado_at <= now() - interval '5 days' AND k.trial_ends_at > now()
           AND s.account_status = 'trial' AND s.source_campaign = 'koda'
           FOR UPDATE OF k SKIP LOCKED
      ),
      reservados AS (
        UPDATE public.koda_prospectos k SET wa_recordatorio_at = now(), updated_at = now()
          FROM elegibles e WHERE k.id = e.eid
        RETURNING k.id AS rid, k.whatsapp AS rwa, (k.negocio->>'nombre') AS rnombre, k.wa_token AS rtoken, k.trial_ends_at AS rfin
      )
      SELECT rid::text AS id, rwa AS whatsapp, rnombre AS nombre, rtoken AS wa_token, rfin AS trial_ends_at FROM reservados`;
  }

  /** koda_ciclo_liberar_recordatorio */
  async liberarRecordatorio(id: string) {
    await this.db.kodaProspecto.updateMany({
      where: { id, estado: 'aceptado' },
      data: { wa_recordatorio_at: null, updated_at: new Date() },
    });
  }

  /** koda_ciclo_suspender_pruebas: pruebas de KODA terminadas sin pagar → perfil inactivo. */
  suspenderPruebas() {
    return this.db.$queryRaw<
      {
        id: string;
        whatsapp: string | null;
        nombre: string | null;
        wa_token: string | null;
        opt_out: boolean;
        conserva_hasta: Date | null;
      }[]
    >`
      WITH terminadas AS (
        SELECT k.id AS tid, k.user_id AS tuid FROM public.koda_prospectos k JOIN public.subscriptions s ON s.user_id = k.user_id
         WHERE k.estado = 'aceptado' AND k.trial_ends_at <= now() AND s.account_status = 'trial' AND s.source_campaign = 'koda'
           FOR UPDATE OF k
      ),
      subs AS (
        UPDATE public.subscriptions s SET account_status = 'expired' WHERE s.user_id IN (SELECT tuid FROM terminadas) RETURNING s.user_id
      ),
      perfiles AS (
        UPDATE public.profiles p SET is_active = false WHERE p.id IN (SELECT tuid FROM terminadas) RETURNING p.id
      ),
      negocios AS (
        UPDATE public.koda_prospectos k SET estado = 'vencido', suspendido_at = now(), updated_at = now()
          FROM terminadas t WHERE k.id = t.tid
        RETURNING k.id AS rid, k.whatsapp AS rwa, (k.negocio->>'nombre') AS rnombre, k.wa_token AS rtoken,
                  k.opt_out AS rop, k.suspendido_at + interval '30 days' AS rhasta
      )
      SELECT rid::text AS id, rwa AS whatsapp, rnombre AS nombre, rtoken AS wa_token, rop AS opt_out, rhasta AS conserva_hasta
        FROM negocios`;
  }

  /** koda_ciclo_candidatos_purga */
  candidatosPurga() {
    return this.db.$queryRaw<
      { id: string; motivo: string; nombre: string | null }[]
    >`
      SELECT k.id::text, 'invitación sin aceptar'::text AS motivo, (k.negocio->>'nombre') AS nombre
        FROM public.koda_prospectos k
       WHERE k.purgado_at IS NULL AND k.user_id IS NOT NULL AND k.aceptado_at IS NULL
         AND k.estado IN ('declinado', 'vencido', 'descartado')
         AND COALESCE(k.wa_respuesta_at, k.wa_enviado_at, k.updated_at) < now() - interval '30 days'
      UNION ALL
      SELECT k.id::text, 'prueba terminada sin contratar'::text, (k.negocio->>'nombre')
        FROM public.koda_prospectos k
       WHERE k.purgado_at IS NULL AND k.user_id IS NOT NULL AND k.estado = 'vencido' AND k.aceptado_at IS NOT NULL
         AND k.suspendido_at < now() - interval '30 days'
         AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = k.user_id AND s.account_status = 'active')`;
  }

  /** koda_ciclo_purgar: borra la cuenta y su contenido (irreversible). */
  purgar(id: string): Promise<{ ya: boolean; uid?: string }> {
    return this.db.$transaction(async (tx) => {
      const f = await this.lock(tx, id);
      if (f.purgado_at || !f.user_id) return { ya: true };
      const uid = f.user_id;
      if (
        await tx.subscription.count({
          where: { user_id: uid, account_status: 'active' },
        })
      ) {
        throw new KodaRuleError('Tiene una suscripción activa: no se borra');
      }
      for (const [tabla, col] of PURGA) {
        await tx.$executeRawUnsafe(
          `DELETE FROM public.${tabla} WHERE ${col} = $1::uuid`,
          uid,
        );
      }
      await tx.subscription.deleteMany({ where: { user_id: uid } });
      await tx.profile.deleteMany({ where: { id: uid } });
      await tx.authUser.deleteMany({ where: { id: uid } });
      await tx.kodaProspecto.update({
        where: { id },
        data: {
          user_id: null,
          username: null,
          negocio: {},
          relleno: Prisma.DbNull,
          clave: null,
          theme: null,
          rubro: null,
          email_real: false,
          wa_token: null,
          wa_message_id: null,
          wa_error: null,
          whatsapp: f.opt_out ? f.whatsapp : null,
          detalle:
            'Datos eliminados (plazo de 30 días de la política de privacidad)',
          purgado_at: new Date(),
          updated_at: new Date(),
        },
      });
      return { ya: false, uid };
    });
  }

  /** admin_koda_set_estado (panel del super admin). */
  setEstadoAdmin(
    adminId: string,
    id: string,
    estado: string,
  ): Promise<KodaProspecto> {
    return this.db.$transaction(async (tx) => {
      const f = await this.lock(tx, id);
      if (!ESTADOS.includes(estado))
        throw new KodaRuleError(`Estado no válido: ${estado || 'vacío'}`);
      if (!(PASOS_ADMIN[f.estado] ?? []).includes(estado)) {
        throw new KodaRuleError(
          `No se puede pasar de «${f.estado}» a «${estado}»`,
        );
      }
      if (
        ['borrador', 'aprobado', 'wa_enviado', 'aceptado'].includes(estado) &&
        !f.user_id
      ) {
        throw new KodaRuleError(
          'Este negocio no tiene cuenta borrador en Connexo',
        );
      }
      if (estado === 'wa_enviado' && f.opt_out)
        throw new KodaRuleError('Este negocio pidió no recibir más mensajes');
      const ahora = new Date();
      let { aceptado_at, trial_ends_at, wa_enviado_at } = f;
      if (estado === 'aceptado' && f.user_id) {
        await this.startTrial(tx, f.user_id, ahora);
        aceptado_at = ahora;
        trial_ends_at = new Date(ahora.getTime() + 7 * 86_400_000);
      }
      if (estado === 'wa_enviado') wa_enviado_at = ahora;
      return tx.kodaProspecto.update({
        where: { id },
        data: {
          estado,
          wa_enviado_at,
          aceptado_at,
          trial_ends_at,
          revisado_por: adminId,
          revisado_at: ahora,
          updated_at: ahora,
        },
      });
    });
  }

  /** admin_koda_set_nota */
  async setNota(
    id: string,
    nota: string | null | undefined,
  ): Promise<KodaProspecto> {
    const value = (nota ?? '').trim().slice(0, 1000);
    const rows = await this.db.kodaProspecto.updateManyAndReturn({
      where: { id },
      data: { nota_admin: value === '' ? null : value, updated_at: new Date() },
    });
    if (!rows[0]) throw new KodaRuleError('Ese prospecto no existe');
    return rows[0];
  }

  /** admin_koda_set_optout */
  async setOptOut(
    adminId: string,
    id: string,
    value: boolean | null | undefined,
  ): Promise<KodaProspecto> {
    const ahora = new Date();
    const rows = await this.db.kodaProspecto.updateManyAndReturn({
      where: { id },
      data: {
        opt_out: value ?? false,
        revisado_por: adminId,
        revisado_at: ahora,
        updated_at: ahora,
      },
    });
    if (!rows[0]) throw new KodaRuleError('Ese prospecto no existe');
    return rows[0];
  }
}
