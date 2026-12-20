/**
 * Columnas `date` (sin hora) del esquema de clients. PostgREST las devolvía como
 * "YYYY-MM-DD" y el frontend compara esas cadenas; Prisma las entrega como Date.
 * Ningún nombre de esta lista es `timestamptz` en otra tabla (lo verifica
 * date-only-fields.spec.ts contra schema.prisma).
 */
export const DATE_ONLY_FIELDS: ReadonlySet<string> = new Set([
  'appointment_date',
  'check_in',
  'check_out',
  'class_date',
  'date_from',
  'date_to',
  'end_date',
  'event_date',
  'expires_at',
  'frozen_since',
  'next_due_date',
  'next_visit_date',
  'record_date',
  'release_date',
  'reservation_date',
  'session_date',
  'start_date',
  'target_date',
]);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Date → "YYYY-MM-DD" (en UTC, que es como Prisma representa un `date`). */
export function formatDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/**
 * Entrada: "YYYY-MM-DD" en una columna `date` → Date a medianoche UTC
 * (Prisma rechaza la fecha sola como texto). Lo demás queda igual.
 */
export function parseDateOnlyInputs<T extends Record<string, unknown>>(
  data: T,
): T {
  const out: Record<string, unknown> = { ...data };
  for (const [key, value] of Object.entries(out)) {
    if (
      DATE_ONLY_FIELDS.has(key) &&
      typeof value === 'string' &&
      ISO_DATE.test(value)
    ) {
      out[key] = new Date(`${value}T00:00:00.000Z`);
    }
  }
  return out as T;
}
