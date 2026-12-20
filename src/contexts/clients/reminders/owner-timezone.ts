/**
 * owner_timezone: `profiles.reminder_tz` o, si no hay, la zona deducida de la
 * ubicación. Los patrones son nombres completos de país o capital: uno corto
 * como 'espa' encajaría con "Calle Esperanza, Quito" (7 h de desfase).
 */
const BY_LOCATION: [readonly string[], string][] = [
  [['venezuela', 'caracas'], 'America/Caracas'],
  [['colombia', 'bogot'], 'America/Bogota'],
  [['peru', 'perú'], 'America/Lima'],
  [['mexico', 'méxico'], 'America/Mexico_City'],
  [['chile', 'santiago'], 'America/Santiago'],
  [['argentina', 'buenos aires'], 'America/Argentina/Buenos_Aires'],
  [['españa', 'espana', 'madrid', 'barcelona'], 'Europe/Madrid'],
];

export function ownerTimezone(
  reminderTz: string | null,
  location: string | null,
): string {
  const tz = (reminderTz ?? '').trim();
  if (tz) return tz;
  const loc = (location ?? '').toLowerCase();
  return (
    BY_LOCATION.find(([words]) => words.some((w) => loc.includes(w)))?.[1] ??
    'America/Guayaquil'
  );
}
