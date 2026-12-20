import { Inject, Injectable } from '@nestjs/common';
import {
  type KodaProspecto,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import {
  AUTH_USERS_REPOSITORY,
  type AuthUsersRepository,
} from '../auth/auth-users.repository.js';
import {
  CLIENTS_PASSWORD_HASHER,
  type PasswordHasher,
} from '../auth/password-hasher.js';
import { claveDePack, KodaProfileFiller } from './koda-profile-filler.js';
import {
  correoInterno,
  DOMINIO_SINTETICO,
  EMAIL_RE,
  type Json,
  str,
  textoAleatorio,
  UUID_RE,
  WHATSAPP_RE,
} from './koda-text.js';

/** Respuesta HTTP de una acción del puente (mismo código que la Edge Function). */
export interface BridgeResult {
  status: number;
  body: Json;
}

const ok = (body: Json): BridgeResult => ({ status: 200, body });
const err = (status: number, error: string): BridgeResult => ({
  status,
  body: { error },
});

/** Pasos que KODA puede dar sobre un borrador; el resto del embudo lo maneja Connexo. */
const PASOS_DESDE_KODA: Record<string, string[]> = {
  borrador: ['aprobado', 'descartado'],
  aprobado: ['borrador', 'descartado'],
  descartado: ['borrador'],
};

function respuesta(fila: Json) {
  return {
    ok: true,
    estado: fila.estado,
    profile_id: fila.user_id ?? null,
    username: fila.username ?? null,
    theme: fila.theme ?? null,
    detalle: fila.detalle ?? null,
    clave: fila.clave ?? null,
  };
}

/** El lote que manda KODA ({ id, numero, nombre }), o null si no es válido. */
function leerLote(
  x: unknown,
): { id: string; numero: number; nombre: string | null } | null {
  const l = x as Json | null | undefined;
  if (!l || typeof l.id !== 'string' || !UUID_RE.test(l.id)) return null;
  const numero = Number(l.numero);
  if (!Number.isInteger(numero) || numero < 1 || numero > 100000) return null;
  return { id: l.id, numero, nombre: str(l.nombre, 80) };
}

function resumenRelleno(r: Json | null | undefined): Json | null {
  if (!r) return null;
  const vals = Object.values((r.campos ?? {}) as Record<string, string>);
  const n = (o: string) => vals.filter((v) => v === o).length;
  return {
    paquete: r.paquete ?? null,
    koda: n('koda'),
    banco: n('banco'),
    mixto: n('mixto'),
    enlaces: Number(r.enlaces ?? 0),
    tablas: r.tablas ?? {},
  };
}

const uuids = (x: unknown, max: number) =>
  [
    ...new Set(
      (Array.isArray(x) ? x : []).filter(
        (v): v is string => typeof v === 'string' && UUID_RE.test(v),
      ),
    ),
  ].slice(0, max);

/**
 * Port de la Edge Function kodaIntake: KODA envía negocios y aquí se crea un
 * perfil BORRADOR (inactivo, plan ULTRA, plantilla de su rubro) por cada uno.
 */
@Injectable()
export class KodaIntakeService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly filler: KodaProfileFiller,
    @Inject(AUTH_USERS_REPOSITORY) private readonly users: AuthUsersRepository,
    @Inject(CLIENTS_PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {}

  async handle(body: Json): Promise<BridgeResult> {
    switch (body.action) {
      case 'upsert':
        return this.upsert(body);
      case 'status':
        return this.estados(body);
      case 'rellenar':
        return this.rellenar(body);
      case 'detalle':
        return this.detalle(body);
      case 'estado_set':
        return this.cambiarEstado(body);
      case 'auditar':
        return this.auditar(body);
      case 'lote_set':
        return this.fijarLote(body);
      default:
        return err(400, 'Acción desconocida.');
    }
  }

  private guardar(previo: KodaProspecto | null, fila: Json) {
    const data = fila as Prisma.KodaProspectoUncheckedCreateInput;
    return previo
      ? this.db.kodaProspecto.update({ where: { id: previo.id }, data })
      : this.db.kodaProspecto.create({ data });
  }

  private async upsert(body: Json): Promise<BridgeResult> {
    const k: Json = body.koda ?? {};
    const n: Json = body.negocio ?? {};
    if (typeof k.envio_id !== 'string' || !UUID_RE.test(k.envio_id))
      return err(400, 'koda.envio_id inválido.');
    if (typeof k.prospect_id !== 'string' || !UUID_RE.test(k.prospect_id))
      return err(400, 'koda.prospect_id inválido.');
    const nombre = str(n.nombre, 120);
    if (!nombre) return err(400, 'negocio.nombre es obligatorio.');
    const whatsapp = str(n.whatsapp, 20);
    if (!whatsapp || !WHATSAPP_RE.test(whatsapp)) {
      return err(
        400,
        'negocio.whatsapp debe ser un celular de Ecuador (+5939XXXXXXXX).',
      );
    }

    // Idempotencia: un mismo prospecto nunca crea dos cuentas.
    const previos = await this.db.kodaProspecto.findMany({
      where: {
        OR: [
          { koda_envio_id: k.envio_id },
          { koda_prospect_id: k.prospect_id },
        ],
      },
      take: 2,
    });
    if (previos.length > 1)
      return err(500, 'JSON object requested, multiple (or no) rows returned');
    const previo = previos[0] ?? null;
    if (previo?.user_id) return ok(respuesta(previo));

    const rubro = str(n.rubro, 40);
    const categoria = str(n.categoria, 120);
    const lote = leerLote(k.lote);
    const { theme, clave } = await this.filler.resolverPlantilla(
      rubro,
      categoria,
      nombre,
    );
    const comun: Json = {
      koda_envio_id: k.envio_id,
      koda_prospect_id: k.prospect_id,
      koda_owner_email: str(k.owner_email, 200),
      koda_owner_nombre: str(k.owner_nombre, 200),
      busqueda_job_id:
        typeof k.busqueda?.job_id === 'string' &&
        UUID_RE.test(k.busqueda.job_id)
          ? k.busqueda.job_id
          : null,
      busqueda_nombre: str(k.busqueda?.nombre, 200),
      ...(lote
        ? {
            lote_id: lote.id,
            lote_numero: lote.numero,
            lote_nombre: lote.nombre,
          }
        : {}),
      rubro,
      whatsapp,
      negocio: n,
      updated_at: new Date(),
    };

    // Un celular nunca recibe dos perfiles ni dos saludos.
    const gemelos = await this.db.kodaProspecto.findMany({
      where: { whatsapp },
    });
    const gemelo = gemelos.find(
      (g) =>
        g.id !== previo?.id &&
        g.koda_envio_id !== k.envio_id &&
        g.koda_prospect_id !== k.prospect_id &&
        (g.opt_out || g.wa_enviado_at || g.user_id),
    );
    if (gemelo) {
      const quien = String((gemelo.negocio as Json)?.nombre ?? 'otro negocio');
      const data = await this.guardar(previo, {
        ...comun,
        estado: 'descartado',
        theme: null,
        user_id: null,
        detalle: `Duplicado: ese celular ya está en Connexo como «${quien}» (${gemelo.estado}). No se creó otro perfil ni se le escribirá.`,
      });
      return ok(respuesta(data));
    }

    if (!theme) {
      const data = await this.guardar(previo, {
        ...comun,
        estado: 'sin_plantilla',
        theme: null,
        detalle: `El rubro «${rubro ?? 'sin rubro'}» todavía no tiene plantilla en Connexo.`,
      });
      return ok(respuesta(data));
    }

    // ── Cuenta borrador (sin correo: auth.admin.createUser no envía nada) ──
    const username = await this.filler.usernameLibre(nombre, str(n.ciudad, 80));
    const emailKoda = str(n.email, 200)?.toLowerCase() ?? null;
    const sintetico = (conSufijo = false) =>
      conSufijo
        ? `${username.slice(0, 34)}-${textoAleatorio(4, 'abcdefghjkmnpqrstuvwxyz23456789')}@${DOMINIO_SINTETICO}`
        : correoInterno(username);
    let email = emailKoda && EMAIL_RE.test(emailKoda) ? emailKoda : sintetico();
    let emailReal = email === emailKoda;
    let nota: string | null = null;
    if (emailReal && (await this.users.findByEmail(email))) {
      nota = `El correo ${email} ya tiene cuenta en Connexo; se creó el borrador con un correo interno.`;
      email = sintetico();
      emailReal = false;
    }
    if (!emailReal && (await this.users.findByEmail(email)))
      email = sintetico(true);

    // Clave aleatoria que nadie conoce: al aceptar se genera y entrega otra.
    const password = textoAleatorio(
      32,
      'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!#$%',
    );
    let uid: string;
    try {
      const created = await this.users.createWithDefaultProfile({
        email,
        encrypted_password: await this.hasher.hash(password),
        confirmed: true,
        user_metadata: {
          origen: 'koda',
          koda: true,
          username,
          displayName: nombre,
          full_name: nombre,
        },
      });
      uid = created.id;
    } catch (e) {
      return err(
        500,
        `No se pudo crear la cuenta: ${e instanceof Error ? e.message : 'sin detalle'}`,
      );
    }
    const deshacer = () => this.users.deleteWithProfile(uid);

    try {
      // Perfil INACTIVO: no se muestra en público hasta que el negocio acepte.
      await this.db.profile.update({
        where: { id: uid },
        data: {
          email,
          username,
          displayName: nombre,
          plan: 'ultra',
          theme,
          location: str(n.direccion, 300) ?? str(n.ciudad, 120) ?? 'Ecuador',
          is_active: false,
        },
      });
    } catch (e) {
      await deshacer();
      return err(
        500,
        `No se pudo crear el perfil: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    let data: KodaProspecto;
    try {
      data = await this.guardar(previo, {
        ...comun,
        user_id: uid,
        username,
        theme,
        estado: 'borrador',
        detalle: nota,
        email_real: emailReal,
      });
    } catch (e) {
      await deshacer();
      return err(500, e instanceof Error ? e.message : String(e));
    }

    const relleno = await this.filler.aplicarRelleno(
      data as unknown as Json,
      uid,
      theme,
      clave,
      n,
      username,
    );
    return ok({ ...respuesta(relleno.fila), relleno_ok: relleno.ok });
  }

  private async rellenar(body: Json): Promise<BridgeResult> {
    const envio = body.envio_id;
    if (typeof envio !== 'string' || !UUID_RE.test(envio))
      return err(400, 'envio_id inválido.');
    const fila = await this.db.kodaProspecto.findFirst({
      where: { koda_envio_id: envio },
    });
    if (!fila) return err(404, 'Ese envío no existe.');
    if (!fila.user_id || !fila.theme)
      return err(409, 'Ese envío no tiene cuenta borrador.');
    if (fila.estado !== 'borrador')
      return err(
        409,
        `Solo se puede rellenar un borrador (estado actual: ${fila.estado}).`,
      );
    const negocio = (fila.negocio ?? {}) as Json;
    const clave = claveDePack(
      fila.rubro ?? null,
      str(negocio.categoria, 120),
      str(negocio.nombre, 120),
    );
    const res = await this.filler.aplicarRelleno(
      fila as unknown as Json,
      fila.user_id,
      fila.theme,
      clave,
      negocio,
      fila.username ?? '',
    );
    return ok({
      ...respuesta(res.fila),
      relleno_ok: res.ok,
      relleno: res.fila.relleno ?? null,
    });
  }

  private async estados(body: Json): Promise<BridgeResult> {
    const items: Json[] = Array.isArray(body.items)
      ? body.items.slice(0, 500)
      : [];
    const ids = items
      .map((i) => i?.envio_id)
      .filter((x): x is string => typeof x === 'string' && UUID_RE.test(x));
    if (!ids.length) return ok({ ok: true, items: [] });
    const data = await this.db.kodaProspecto.findMany({
      where: { koda_envio_id: { in: ids } },
    });
    return ok({
      ok: true,
      items: data.map((f) => ({
        envio_id: f.koda_envio_id,
        koda_prospect_id: f.koda_prospect_id,
        estado: f.estado,
        profile_id: f.user_id,
        username: f.username,
        theme: f.theme,
        detalle: f.detalle,
        opt_out: f.opt_out,
        clave: f.clave ?? null,
        relleno_resumen: resumenRelleno(f.relleno as Json | null),
      })),
    });
  }

  private async detalle(body: Json): Promise<BridgeResult> {
    const envio = body.envio_id;
    if (typeof envio !== 'string' || !UUID_RE.test(envio))
      return err(400, 'envio_id inválido.');
    const fila = await this.db.kodaProspecto.findFirst({
      where: { koda_envio_id: envio },
    });
    if (!fila) return err(404, 'Ese envío no existe.');
    return ok({
      ...respuesta(fila),
      relleno: fila.relleno ?? null,
      opt_out: fila.opt_out ?? false,
    });
  }

  private async cambiarEstado(body: Json): Promise<BridgeResult> {
    const envio = body.envio_id;
    const nuevo = body.estado;
    if (typeof envio !== 'string' || !UUID_RE.test(envio))
      return err(400, 'envio_id inválido.');
    if (typeof nuevo !== 'string') return err(400, 'Falta el estado.');
    const fila = await this.db.kodaProspecto.findFirst({
      where: { koda_envio_id: envio },
    });
    if (!fila) return err(404, 'Ese envío no existe.');
    if (!(PASOS_DESDE_KODA[fila.estado] ?? []).includes(nuevo)) {
      return err(
        409,
        `Desde KODA no se puede pasar de «${fila.estado}» a «${nuevo}». Ese paso lo hace Connexo.`,
      );
    }
    if (nuevo === 'borrador' && !fila.user_id)
      return err(409, 'Ese envío no tiene cuenta borrador.');
    if (nuevo === 'aprobado' && body.forzar !== true) {
      if (!fila.user_id) return err(409, 'Ese envío no tiene cuenta borrador.');
      const faltan = await this.filler.faltantes(
        fila.user_id,
        await this.filler.cargarPaquete(fila.clave ?? null),
      );
      if (faltan.length) {
        return err(
          409,
          `No se puede aprobar: al perfil le falta ${faltan.join(', ')}. Rehaz el contenido y vuelve a intentar.`,
        );
      }
    }
    const data = await this.db.kodaProspecto.update({
      where: { id: fila.id },
      data: { estado: nuevo, updated_at: new Date() },
    });
    return ok(respuesta(data));
  }

  private async fijarLote(body: Json): Promise<BridgeResult> {
    const lote = leerLote(body.lote);
    if (!lote) return err(400, 'lote inválido (id, numero, nombre).');
    const ids = uuids(body.envio_ids, 500);
    if (!ids.length) return ok({ ok: true, actualizados: 0 });
    const { count } = await this.db.kodaProspecto.updateMany({
      where: { koda_envio_id: { in: ids } },
      data: {
        lote_id: lote.id,
        lote_numero: lote.numero,
        lote_nombre: lote.nombre,
      },
    });
    return ok({ ok: true, actualizados: count });
  }

  private async auditar(body: Json): Promise<BridgeResult> {
    const ids = uuids(body.envio_ids, 25);
    if (!ids.length) return ok({ ok: true, items: [] });
    const data = await this.db.kodaProspecto.findMany({
      where: { koda_envio_id: { in: ids } },
    });
    const items: Json[] = [];
    for (const f of data) {
      const faltan = f.user_id
        ? await this.filler.faltantes(
            f.user_id,
            await this.filler.cargarPaquete(f.clave ?? null),
          )
        : ['la cuenta borrador'];
      items.push({
        envio_id: f.koda_envio_id,
        username: f.username,
        theme: f.theme,
        clave: f.clave ?? null,
        estado: f.estado,
        faltan,
      });
    }
    return ok({ ok: true, items });
  }
}
