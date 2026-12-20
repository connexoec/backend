/**
 * Utilidades de fecha/hora local del negocio, port de `_<vertical>_tz`,
 * `_<vertical>_now` y de la aritmética de `date` de PostgreSQL.
 */

export const DEFAULT_TIME_ZONE = 'America/Guayaquil';

/** Zona de la configuración si es válida (pg_timezone_names); si no, Guayaquil. */
export function validTimeZone(tz: unknown): string {
  const v = typeof tz === 'string' ? tz.trim() : '';
  if (!v) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v });
    return v;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** `now() AT TIME ZONE tz` como fecha 'YYYY-MM-DD' y hora 'HH:MM:SS'. */
export function localNow(
  now: Date,
  timeZone: string,
): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
  };
}

/** 'YYYY-MM-DD' → Date a medianoche UTC (columnas `@db.Date`). */
export const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** `fecha + n` (días). */
export function addDays(iso: string, days: number): string {
  const d = asDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** `a - b` entre fechas (días). */
export const daysBetween = (a: string, b: string) =>
  Math.round((asDate(a).getTime() - asDate(b).getTime()) / 86_400_000);

/** 'HH:MM' → 'HH:MM:SS' para comparar como `::time`; vacío = medianoche. */
export function asTime(t: string | null | undefined): string {
  const v = (t ?? '').trim();
  if (!v) return '00:00:00';
  return v.length === 5 ? `${v}:00` : v;
}

/** `COALESCE(NULLIF(x, '')::int, def)` */
export function intSetting(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), max);

/** `left(x, n)` que respeta null. */
export const clip = (v: string | null, n: number) =>
  v === null ? null : v.slice(0, n);
