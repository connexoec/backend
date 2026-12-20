import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { logoSvg, sanearPaleta } from './koda-palette.js';
import {
  EMAIL_RE,
  type Json,
  sinAcentos,
  slug,
  str,
  textoAleatorio,
  WHATSAPP_RE,
} from './koda-text.js';

type Origen = 'koda' | 'banco' | 'mixto';
export interface TablaSemilla {
  tabla: string;
  propietario: string;
  filas: Json[];
}
export interface Paquete {
  logo?: { etiqueta?: string; fondo?: string; acento?: string; texto?: string };
  copy?: { jobTitle?: string; bio?: string; aboutMe?: string };
  perfil?: Json;
  tablas?: TablaSemilla[];
}
interface Vars {
  nombre: string;
  ciudad: string | null;
  ubicacion: string;
  username: string;
  wa593: string;
}

const USERNAMES_RESERVADOS = new Set([
  'auth',
  'dashboard',
  'admin',
  'api',
  'login',
  'registro',
  'signup',
  'superadmin',
  'assets',
  'public',
]);

// Fotografía: «photograph» cubre photographer/photography; «fotograf», fotógrafo/fotografía.
const FOTO_RE =
  /photograph|photo.?(studio|lab)|portrait.?studio|fotograf|foto.?estudio|estudio.?foto|laboratorio.?foto/;
const SOBRE_CATEGORIA: { re: RegExp; theme: string; conNombre?: boolean }[] = [
  { re: /veterinar|pet.?(shop|store)|mascota/, theme: 'petcare' },
  {
    re: /inmobiliar|estate.?agent|real.?estate|bienes.?raices/,
    theme: 'realty',
  },
  { re: FOTO_RE, theme: 'photo', conNombre: true },
];

/** Tablas de plantilla que el banco puede sembrar → delegado de Prisma. */
const TABLAS_SEMBRABLES = new Set([
  'barber_staff',
  'ecom_staff',
  'realty_agents',
  'realty_properties',
  'gym_plans',
  'gym_coaches',
  'gym_classes',
  'hotel_rooms',
  'hotel_services',
  'sublima_products',
  'books_titles',
  'stage_classes',
  'photo_works',
  'photo_packages',
  'photo_team',
]);
const PLANTILLAS_CON_PRUEBA_SOCIAL = new Set(['gastro', 'petcare', 'medical']);
const TABLA_ETIQUETA: Record<string, string> = {
  barber_staff: 'equipo',
  ecom_staff: 'equipo',
  realty_agents: 'asesores',
  realty_properties: 'propiedades',
  gym_plans: 'planes',
  gym_classes: 'clases',
  gym_coaches: 'entrenadores',
  hotel_rooms: 'habitaciones',
  hotel_services: 'servicios del hotel',
  sublima_products: 'productos',
  books_titles: 'libros',
  stage_classes: 'clases',
  photo_works: 'portafolio',
  photo_packages: 'paquetes',
  photo_team: 'equipo',
};
const COLS_IMAGEN = [
  'image_url',
  'photo_url',
  'images',
  'cover_url',
  'imageURL',
  'image',
];
const CON_PRODUCTOS = new Set([
  'gastro',
  'barber',
  'ecom',
  'medical',
  'petcare',
  'stage',
  'default',
]);

const vacia = (v: unknown): boolean =>
  v === null ||
  v === undefined ||
  (typeof v === 'string' && !v.trim()) ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

/** Nicho del banco de recursos (koda_recursos_nicho.clave) que le toca a este negocio. */
export function claveDePack(
  rubro: string | null,
  categoria: string | null,
  nombre: string | null = null,
): string | null {
  const cat = sinAcentos(categoria ?? '').toLowerCase();
  const texto = `${cat} ${sinAcentos(nombre ?? '').toLowerCase()}`;
  if (
    rubro === 'musicos' &&
    /music.?school|educational|school|escuela|academia|conservatorio/.test(
      texto,
    )
  )
    return 'academia_musica';
  if (FOTO_RE.test(texto)) return 'fotografia';
  if (/veterinar/.test(cat)) return 'veterinaria';
  if (/pet.?(shop|store)|mascota/.test(cat)) return 'mascotas';
  if (/inmobiliar|estate.?agent|real.?estate|bienes.?raices/.test(cat))
    return 'inmobiliaria';
  if (rubro === 'belleza') return /barber/.test(cat) ? 'barberia' : 'belleza';
  if (rubro === 'salud')
    return /doctor|clinic|hospital|medic|physio|fisio|dentist|dental|odontolog/.test(
      cat,
    )
      ? 'clinica'
      : 'salud';
  return rubro;
}

/** Cambia {{nombre}}, {{ciudad}}, {{ubicacion}}, {{username}} y {{wa593}}; sin ciudad, «en {{ciudad}}» desaparece. */
function sustituir(valor: unknown, vars: Vars): unknown {
  if (typeof valor === 'string') {
    if (!valor.includes('{{')) return valor;
    let s = valor.split('{{nombre}}').join(vars.nombre);
    s = vars.ciudad
      ? s.split('{{ciudad}}').join(vars.ciudad)
      : s
          .replace(/\s+en \{\{ciudad\}\}/g, '')
          .split('{{ciudad}}')
          .join('');
    return s
      .split('{{ubicacion}}')
      .join(vars.ubicacion)
      .split('{{username}}')
      .join(vars.username)
      .split('{{wa593}}')
      .join(vars.wa593);
  }
  if (Array.isArray(valor)) return valor.map((v) => sustituir(v, vars));
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor as Json).map(([k, v]) => [k, sustituir(v, vars)]),
    );
  }
  return valor;
}

/** URL de una red o web a partir de lo que trajo KODA (URL, @usuario o dominio). */
function urlRed(
  v: unknown,
  red: 'instagram' | 'facebook' | 'tiktok' | 'website',
): string | null {
  const t = str(v, 300);
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return null;
  const h = t.replace(/^@/, '');
  if (red === 'instagram' && /^[\w.]+$/.test(h))
    return `https://instagram.com/${h}`;
  if (red === 'facebook' && /^[\w.-]+$/.test(h))
    return `https://facebook.com/${h}`;
  if (red === 'tiktok' && /^[\w.]+$/.test(h)) return `https://tiktok.com/@${h}`;
  if (/^[^\s/]+\.[^\s]{2,}/.test(t)) return `https://${t}`;
  return null;
}

function frasePuntaje(rating: unknown, resenas: unknown): string | null {
  const r = typeof rating === 'number' ? rating : Number(rating);
  if (!Number.isFinite(r) || r <= 0 || r > 5) return null;
  const c = Math.round(Number(resenas));
  const base = `⭐ ${r.toFixed(1)} en Google`;
  return Number.isFinite(c) && c > 0
    ? `${base} (${c} ${c === 1 ? 'reseña' : 'reseñas'})`
    : base;
}

/** Relleno de borradores de KODA: plantilla, banco de recursos, logo, enlaces y control de completitud. */
@Injectable()
export class KodaProfileFiller {
  constructor(private readonly db: ClientsPrismaService) {}

  /** Plantilla (profiles.theme) y nicho del banco; theme null si su rubro aún no tiene. */
  async resolverPlantilla(
    rubro: string | null,
    categoria: string | null,
    nombre: string | null = null,
  ) {
    const clave = claveDePack(rubro, categoria, nombre);
    const cat = sinAcentos(categoria ?? '').toLowerCase();
    const texto = `${cat} ${sinAcentos(nombre ?? '').toLowerCase()}`;
    for (const o of SOBRE_CATEGORIA)
      if (o.re.test(o.conNombre ? texto : cat))
        return { theme: o.theme, clave };
    if (!rubro) return { theme: null, clave };
    const r = await this.db.kodaRubroPlantilla.findUnique({
      where: { rubro },
      select: { theme: true },
    });
    return { theme: r?.theme ?? null, clave };
  }

  /** Username público único: nombre, nombre-ciudad, nombre-2…, nombre-xxxxx. */
  async usernameLibre(nombre: string, ciudad: string | null): Promise<string> {
    const base =
      (slug(nombre).slice(0, 40) || 'negocio').replace(/^-+|-+$/g, '') ||
      'negocio';
    const candidatos = [base];
    const c = ciudad ? slug(ciudad).slice(0, 20) : '';
    if (c) candidatos.push(`${base}-${c}`);
    for (let i = 2; i <= 9; i++) candidatos.push(`${base}-${i}`);
    candidatos.push(
      `${base}-${textoAleatorio(5, 'abcdefghjkmnpqrstuvwxyz23456789')}`,
    );
    for (const u of candidatos) {
      if (USERNAMES_RESERVADOS.has(u)) continue;
      if (!(await this.db.profile.count({ where: { username: u } }))) return u;
    }
    return `${base}-${textoAleatorio(8, 'abcdefghjkmnpqrstuvwxyz23456789')}`;
  }

  async cargarPaquete(clave: string | null): Promise<Paquete | null> {
    if (!clave) return null;
    const r = await this.db.kodaRecursosNicho.findUnique({
      where: { clave },
      select: { pack: true },
    });
    return (r?.pack as Paquete | undefined) ?? null;
  }

  /** Siembra las tablas de la plantilla (ids reasignados y referencias corregidas). */
  private async sembrarTablas(
    uid: string,
    tablas: TablaSemilla[],
    vars: Vars,
  ): Promise<Record<string, number>> {
    for (const t of tablas) {
      if (!TABLAS_SEMBRABLES.has(t.tabla) || !/^[a-z_]+$/.test(t.propietario))
        throw new Error(`tabla no permitida: ${t.tabla}`);
    }
    const ids = new Map<string, string>();
    for (const t of tablas)
      for (const f of t.filas)
        if (typeof f.id === 'string') ids.set(f.id, randomUUID());

    for (const t of [...tablas].reverse()) {
      await this.db.$executeRawUnsafe(
        `DELETE FROM public.${t.tabla} WHERE ${t.propietario} = $1::uuid`,
        uid,
      );
    }
    const hechas: Record<string, number> = {};
    for (const t of tablas) {
      const filas = t.filas.map((f) => {
        const o: Json = {};
        for (const [k, v] of Object.entries(sustituir(f, vars) as Json))
          o[k] = typeof v === 'string' && ids.has(v) ? ids.get(v) : v;
        o[t.propietario] = uid;
        return o;
      });
      if (!filas.length) continue;
      await this.insertRows(t.tabla, filas);
      hechas[t.tabla] = filas.length;
    }
    return hechas;
  }

  /**
   * INSERT de filas JSON: solo con las columnas que trae cada fila (las demás
   * toman su DEFAULT) y con los tipos que convierte Postgres, como PostgREST.
   * Los nombres de columna se validan contra el catálogo de la tabla.
   */
  private async insertRows(tabla: string, filas: Json[]) {
    const known = new Set(
      (
        await this.db.$queryRaw<{ column_name: string }[]>`
          SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${tabla}`
      ).map((c) => c.column_name),
    );
    for (const fila of filas) {
      const cols = Object.keys(fila);
      const unknown = cols.find((c) => !known.has(c));
      if (unknown)
        throw new Error(
          `${tabla}: Could not find the '${unknown}' column of '${tabla}'`,
        );
      const list = cols.map((c) => `"${c}"`).join(', ');
      await this.db.$executeRawUnsafe(
        `INSERT INTO public.${tabla} (${list}) SELECT ${list} FROM jsonb_populate_record(NULL::public.${tabla}, $1::jsonb)`,
        JSON.stringify(fila),
      );
    }
  }

  /** Completa el perfil con lo de KODA + el banco y arma sus enlaces. Devuelve el origen de cada campo. */
  async rellenarPerfil(
    uid: string,
    theme: string,
    clave: string | null,
    n: Json,
    username: string,
  ): Promise<Json> {
    const nombre = str(n.nombre, 120);
    if (!nombre) throw new Error('El negocio no tiene nombre.');
    const ciudad = str(n.ciudad, 80);
    const paquete = await this.cargarPaquete(clave);
    const waKoda = str(n.whatsapp, 20);
    const vars: Vars = {
      nombre,
      ciudad,
      username,
      ubicacion: ciudad ?? 'Ecuador',
      wa593: waKoda && WHATSAPP_RE.test(waKoda) ? waKoda.slice(1) : '',
    };
    const banco = (
      paquete?.perfil ? sustituir(paquete.perfil, vars) : {}
    ) as Json;
    Object.assign(banco, sanearPaleta(banco));
    const copy = (paquete?.copy ? sustituir(paquete.copy, vars) : {}) as Json;

    const cols: Json = {};
    const origen: Record<string, Origen> = {};
    const poner = (k: string, v: unknown, de: Origen) => {
      if (v === undefined || v === null || v === '') return;
      cols[k] = v;
      origen[k] = de;
    };

    for (const [k, v] of Object.entries(banco)) poner(k, v, 'banco');
    for (const k of ['jobTitle', 'bio', 'aboutMe']) poner(k, copy[k], 'banco');

    poner('displayName', nombre, 'koda');
    poner('company', nombre, 'koda');
    const direccion = str(n.direccion, 300) ?? str(n.ciudad, 120);
    if (direccion) {
      poner('location', direccion, 'koda');
      poner('locations', [direccion], 'koda');
    }
    poner('phone', str(n.telefono, 30), 'koda');
    const wa = str(n.whatsapp, 20);
    if (wa && WHATSAPP_RE.test(wa))
      poner('whatsapp', '0' + wa.slice(4), 'koda');
    const correo = str(n.email, 200)?.toLowerCase();
    if (correo && EMAIL_RE.test(correo)) poner('contactEmail', correo, 'koda');

    const redes: Record<string, string> = {};
    for (const r of ['instagram', 'facebook', 'tiktok', 'website'] as const) {
      const u = urlRed(n[r], r);
      if (u) redes[r] = u;
    }
    if (Object.keys(redes).length) poner('socialMedia', redes, 'koda');

    const descripcion = str(n.descripcion, 300);
    if (descripcion) poner('bio', descripcion, 'koda');
    const puntaje = frasePuntaje(n.rating, n.reviews_count);
    if (puntaje) {
      if (PLANTILLAS_CON_PRUEBA_SOCIAL.has(theme))
        poner('socialProof', puntaje, 'koda');
      else
        poner(
          'bio',
          `${cols.bio ? cols.bio + ' ' : ''}${puntaje}`,
          cols.bio && origen.bio === 'banco' ? 'mixto' : 'koda',
        );
    }

    // El logo también es la foto de perfil: un borrador nunca debe verse sin foto.
    const logo = logoSvg(
      nombre,
      paquete?.logo?.etiqueta ?? '',
      paquete?.logo?.fondo,
      paquete?.logo?.acento,
      paquete?.logo?.texto,
    );
    poner('logoURL', logo, 'banco');
    poner('profilePhotoURL', logo, 'banco');

    try {
      await this.db.profile.update({
        where: { id: uid },
        data: cols as Prisma.ProfileUpdateInput,
      });
    } catch (e) {
      throw new Error(
        `perfil: ${e instanceof Error ? e.message.split('\n').pop() : String(e)}`,
      );
    }

    const enlaces: { title: string; url: string }[] = [];
    if (wa && WHATSAPP_RE.test(wa)) {
      enlaces.push({
        title: 'Escríbenos por WhatsApp',
        url: `https://wa.me/${wa.slice(1)}?text=${encodeURIComponent('Hola, vi tu perfil y quisiera más información.')}`,
      });
    }
    const mapa = str(n.google_maps_url, 500);
    if (mapa && /^https?:\/\//i.test(mapa))
      enlaces.push({ title: 'Ubicación en Google Maps', url: mapa });
    if (redes.instagram)
      enlaces.push({ title: 'Síguenos en Instagram', url: redes.instagram });
    if (redes.facebook)
      enlaces.push({ title: 'Síguenos en Facebook', url: redes.facebook });
    if (redes.tiktok)
      enlaces.push({ title: 'Síguenos en TikTok', url: redes.tiktok });
    if (redes.website)
      enlaces.push({ title: 'Visita nuestra página web', url: redes.website });

    await this.db.link.deleteMany({ where: { userId: uid } });
    if (enlaces.length) {
      await this.db.link.createMany({
        data: enlaces.map((e, i) => ({
          userId: uid,
          title: e.title,
          url: e.url,
          isActive: true,
          order: i,
          clickCount: 0,
        })),
      });
    }
    const tablas = paquete?.tablas?.length
      ? await this.sembrarTablas(uid, paquete.tablas, vars)
      : {};
    return {
      paquete: paquete ? clave : null,
      campos: origen,
      enlaces: enlaces.length,
      tablas,
    };
  }

  /** Lo que le falta al borrador para verse completo (vacío = completo). */
  async faltantes(uid: string, paquete: Paquete | null): Promise<string[]> {
    const p = (await this.db.profile.findUnique({
      where: { id: uid },
    })) as Json | null;
    if (!p) return ['el perfil'];
    const f = new Set<string>();
    const exige: [string, string][] = [
      ['profilePhotoURL', 'foto de perfil'],
      ['logoURL', 'logo'],
      ['coverImageURL', 'portada'],
      ['jobTitle', 'título'],
      ['bio', 'descripción'],
      ['aboutMe', 'sobre nosotros'],
      ['location', 'dirección'],
      ['whatsapp', 'WhatsApp'],
      ['backgroundColor', 'colores'],
      ['buttonColor', 'colores'],
      ['textColor', 'colores'],
    ];
    for (const [k, etiqueta] of exige) if (vacia(p[k])) f.add(etiqueta);
    if (
      !Array.isArray(p.galleryImageURLs) ||
      p.galleryImageURLs.filter(Boolean).length < 3
    )
      f.add('galería (mínimo 3 fotos)');
    if (!Array.isArray(p.faqs) || p.faqs.length < 3)
      f.add('preguntas frecuentes');
    if (p.theme !== 'stage' && vacia(p.businessHours)) f.add('horario');
    if (!(await this.db.link.count({ where: { userId: uid } })))
      f.add('enlaces');

    const productos: Json[] = Array.isArray(p.products) ? p.products : [];
    const delPaquete: Json[] = Array.isArray(paquete?.perfil?.products)
      ? (paquete.perfil.products as Json[])
      : [];
    if (CON_PRODUCTOS.has(p.theme) || delPaquete.length) {
      if (productos.length < Math.max(3, Math.min(delPaquete.length, 3)))
        f.add('catálogo');
      if (
        delPaquete.some((x) => !vacia(x.imageURL)) &&
        productos.filter((x) => !vacia(x?.imageURL)).length <
          Math.ceil(productos.length * 0.8)
      ) {
        f.add('fotos del catálogo');
      }
    }

    for (const t of paquete?.tablas ?? []) {
      if (!TABLAS_SEMBRABLES.has(t.tabla) || !/^[a-z_]+$/.test(t.propietario))
        continue;
      const etiqueta = TABLA_ETIQUETA[t.tabla] ?? t.tabla;
      let filas: Json[];
      try {
        filas = await this.db
          .$queryRawUnsafe<Json[]>(
            `SELECT to_jsonb(x) AS r FROM public.${t.tabla} x WHERE ${t.propietario} = $1::uuid LIMIT 100`,
            uid,
          )
          .then((rows) => rows.map((row) => row.r as Json));
      } catch {
        f.add(etiqueta);
        continue;
      }
      if (filas.length < t.filas.length) {
        f.add(etiqueta);
        continue;
      }
      const col = COLS_IMAGEN.find((c) => t.filas.some((x) => !vacia(x[c])));
      if (
        col &&
        filas.filter((x) => !vacia(x[col])).length <
          Math.ceil(filas.length * 0.8)
      )
        f.add(`fotos de ${etiqueta}`);
    }
    return [...f];
  }

  /** Rellena y guarda el resultado en koda_prospectos. Nunca lanza: si falla, se avisa en `detalle`. */
  async aplicarRelleno(
    fila: Json,
    uid: string,
    theme: string,
    clave: string | null,
    n: Json,
    username: string,
  ) {
    const ahora = new Date();
    const previo =
      typeof fila.detalle === 'string'
        ? fila.detalle.replace(/^Relleno incompleto:[^·]*(· )?/, '').trim()
        : '';
    try {
      const relleno = await this.rellenarPerfil(uid, theme, clave, n, username);
      const faltan = await this.faltantes(uid, await this.cargarPaquete(clave));
      relleno.faltan = faltan;
      const data = await this.db.kodaProspecto.update({
        where: { id: fila.id as string },
        data: {
          clave,
          relleno: relleno as Prisma.InputJsonValue,
          updated_at: ahora,
          detalle: faltan.length
            ? `Relleno incompleto: falta ${faltan.join(', ')}${previo ? ` · ${previo}` : ''}`
            : previo || null,
        },
      });
      return { ok: faltan.length === 0, fila: data as unknown as Json };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const detalle = `Relleno incompleto: ${msg}${previo ? ` · ${previo}` : ''}`;
      const data = await this.db.kodaProspecto
        .update({
          where: { id: fila.id as string },
          data: { detalle, updated_at: ahora },
        })
        .catch(() => null);
      return {
        ok: false,
        fila: (data as unknown as Json) ?? { ...fila, detalle },
      };
    }
  }
}
