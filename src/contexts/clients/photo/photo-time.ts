/** _photo_min: 'HH:MM' → minutos del día (o null si no es una hora válida). */
export function photoMinutes(time: unknown): number | null {
  if (typeof time !== 'string' || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))
    return null;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** _photo_hhmm: minutos → 'HH:MM'. */
export function photoHhmm(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.trunc(minutes / 60))}:${pad(minutes % 60)}`;
}

/** _photo_default_hours */
export const DEFAULT_WORKING_HOURS = [
  { day: 0, isOpen: false, openTime: '09:00', closeTime: '14:00' },
  { day: 1, isOpen: true, openTime: '09:00', closeTime: '18:00' },
  { day: 2, isOpen: true, openTime: '09:00', closeTime: '18:00' },
  { day: 3, isOpen: true, openTime: '09:00', closeTime: '18:00' },
  { day: 4, isOpen: true, openTime: '09:00', closeTime: '18:00' },
  { day: 5, isOpen: true, openTime: '09:00', closeTime: '18:00' },
  { day: 6, isOpen: true, openTime: '09:00', closeTime: '14:00' },
];

/** tg_photo_booking_fill: minutos de inicio y fin a partir de las horas. */
export function bookingMinutes(row: {
  start_time?: unknown;
  end_time?: unknown;
  full_day?: unknown;
}) {
  if (row.full_day === true) return { start_min: 0, end_min: 1439 };
  const start = photoMinutes(row.start_time) ?? 0;
  return {
    start_min: start,
    end_min: photoMinutes(row.end_time) ?? start + 60,
  };
}
