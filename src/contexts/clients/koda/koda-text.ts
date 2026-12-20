import { randomInt, timingSafeEqual } from 'node:crypto';

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const WHATSAPP_RE = /^\+5939\d{8}$/;
export const VERSION_CONTRATO = 1;

/** Comparación en tiempo constante del secreto compartido. */
export function safeEqual(a: string, b: string): boolean {
  const ea = Buffer.from(a);
  const eb = Buffer.from(b);
  if (ea.length !== eb.length) {
    timingSafeEqual(ea, ea);
    return false;
  }
  return timingSafeEqual(ea, eb);
}

export const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export const slug = (s: string) =>
  sinAcentos(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function textoAleatorio(n: number, alfabeto: string): string {
  let out = '';
  for (let i = 0; i < n; i++) out += alfabeto[randomInt(alfabeto.length)];
  return out;
}

/** Texto recortado o null (como `str` de las Edge Functions). */
export const str = (v: unknown, max = 500): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};

export const normalizar = (s: string) =>
  sinAcentos(s)
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** «12 de diciembre» en la hora de Ecuador. */
export const fechaCorta = (iso: string | Date) =>
  new Date(iso).toLocaleDateString('es-EC', {
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Guayaquil',
  });

/** Una variable de plantilla no admite saltos de línea, tabulaciones ni más de 4 espacios seguidos. */
export const paraVariable = (s: string) =>
  s
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 60);

/**
 * Nombre del negocio tal como se lee en un saludo: sin comillas y, si es largo,
 * lo de antes del primer « - », coma o punto (si eso tiene 12+ letras). Nunca vacío.
 */
export function nombreCorto(original: string): string {
  const limpio = original
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/["“”«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpio.length <= 30) return limpio;
  const primera = limpio.split(/\s[-–—|]\s|\s?,\s?|\.\s/)[0]?.trim() ?? '';
  return primera.length >= 12 ? primera : limpio;
}

/** Buzones de rol que podrían existir de verdad en connexoapp.com. */
const BUZONES_RESERVADOS = new Set([
  'admin',
  'administrador',
  'info',
  'hola',
  'hello',
  'contacto',
  'contact',
  'ventas',
  'sales',
  'soporte',
  'support',
  'ayuda',
  'help',
  'noreply',
  'no-reply',
  'postmaster',
  'abuse',
  'webmaster',
  'root',
  'security',
  'seguridad',
  'billing',
  'pagos',
  'facturacion',
  'marketing',
  'prensa',
  'rrhh',
  'empleo',
  'trabajo',
  'connexo',
  'connexoec',
  'koda',
]);
export const DOMINIO_SINTETICO = 'connexoapp.com';

/** Correo interno de acceso: <usuario>@connexoapp.com (nunca recibe correo). */
export const correoInterno = (username: string): string => {
  const base = username.slice(0, 40);
  return `${BUZONES_RESERVADOS.has(base) ? `${base}-perfil` : base}@${DOMINIO_SINTETICO}`;
};
