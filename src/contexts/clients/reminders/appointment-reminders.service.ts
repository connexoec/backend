import { Inject, Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { addDays, localNow, validTimeZone } from '../shared/business-time.js';
import { ownerTimezone } from './owner-timezone.js';

export type ReminderKind = 'dia' | 'vispera';

/** Vista v_reminder_appointments (citas de todas las verticales). */
const APPOINTMENTS = `
  SELECT seller_id AS owner_id, appointment_date AS appt_date, COALESCE(appointment_time, '') AS appt_time,
         COALESCE(customer_name, 'Cliente') AS customer_name, status, 'ecom' AS source
    FROM public.ecom_appointments
  UNION ALL
  SELECT barber_id, reservation_date, COALESCE(reservation_time, ''), COALESCE(customer_name, 'Cliente'), status, 'barber'
    FROM public.barber_reservations
  UNION ALL
  SELECT restaurant_id, reservation_date, COALESCE(reservation_time, ''), COALESCE(customer_name, 'Cliente'), status, 'gastro'
    FROM public.gastro_reservations
  UNION ALL
  SELECT agency_profile_id, preferred_date::date, '', COALESCE(client_name, 'Cliente'), status, 'realty'
    FROM public.realty_leads WHERE preferred_date ~ '^\\d{4}-\\d{2}-\\d{2}$'
  UNION ALL
  SELECT photo_profile_id, session_date, CASE WHEN full_day THEN '' ELSE COALESCE(start_time, '') END,
         COALESCE(customer_name, 'Cliente'), status, 'photo'
    FROM public.photo_bookings`;

/** appt_is_open */
const CLOSED = [
  'cancelada',
  'cancelado',
  'no_show',
  'completada',
  'completado',
  'atendida',
  'cerrado',
  'entregado',
  'realizada',
  'entregada',
];
const isOpen = (status: string | null) =>
  !CLOSED.includes((status ?? '').trim().toLowerCase());

const URL_BY_SOURCE: Record<string, string> = {
  ecom: '?tab=ecom_appointments',
  barber: '?tab=barber_reservations',
  gastro: '?tab=reservations',
  realty: '?tab=realty_leads',
  photo: '?tab=photo_sessions',
};

interface Appointment {
  owner_id: string;
  appt_date: string;
  appt_time: string;
  customer_name: string;
  status: string | null;
  source: string;
}

function title(kind: ReminderKind, count: number) {
  const when = kind === 'dia' ? 'Hoy' : 'Mañana';
  return `${when} tienes ${count} cita${count === 1 ? '' : 's'} 📅`;
}

/**
 * Port de send_appointment_reminders (cron horario): a las 7:00 locales avisa
 * las citas del día y a las 18:00 las de mañana, una sola vez por día y tipo.
 */
@Injectable()
export class AppointmentRemindersService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly notifications: ClientNotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Devuelve cuántos dueños recibieron aviso. `force` ignora la hora y reenvía. */
  async run(force?: ReminderKind | null): Promise<number> {
    const now = this.clock.now();
    const todayUtc = now.toISOString().slice(0, 10);
    const appointments = await this.db.$queryRawUnsafe<Appointment[]>(
      `SELECT owner_id::text, appt_date::text, appt_time, customer_name, status, source
         FROM (${APPOINTMENTS}) a
        WHERE appt_date BETWEEN $1::date AND $2::date`,
      addDays(todayUtc, -1),
      addDays(todayUtc, 2),
    );
    const owners = [...new Set(appointments.map((a) => a.owner_id))];
    let sent = 0;

    for (const ownerId of owners) {
      const profile = await this.db.profile.findUnique({
        where: { id: ownerId },
        select: { reminder_tz: true, location: true },
      });
      // Zona inválida escrita a mano: no puede tumbar a los demás.
      const tz = validTimeZone(
        ownerTimezone(profile?.reminder_tz ?? null, profile?.location ?? null),
      );
      const local = localNow(now, tz);
      const hour = Number(local.time.slice(0, 2));

      const kind: ReminderKind | null =
        force ?? (hour === 7 ? 'dia' : hour === 18 ? 'vispera' : null);
      if (!kind) continue;
      const target = kind === 'dia' ? local.date : addDays(local.date, 1);

      const due = appointments
        .filter(
          (a) =>
            a.owner_id === ownerId &&
            a.appt_date === target &&
            isOpen(a.status),
        )
        .sort((a, b) =>
          a.appt_time < b.appt_time ? -1 : a.appt_time > b.appt_time ? 1 : 0,
        );
      // Sin citas ese día no se avisa: un "no tienes nada" diario haría silenciar la app.
      if (due.length === 0) continue;

      if (force) {
        await this.db.appointmentReminderLog.deleteMany({
          where: {
            owner_id: ownerId,
            kind,
            target_date: new Date(`${target}T00:00:00.000Z`),
          },
        });
      }
      const inserted = await this.db.$executeRaw`
        INSERT INTO public.appointment_reminder_log (owner_id, kind, target_date, sent_count)
        VALUES (${ownerId}::uuid, ${kind}, ${target}::date, ${due.length})
        ON CONFLICT (owner_id, kind, target_date) DO NOTHING`;
      if (inserted === 0) continue; // ya se había enviado

      const first = due.slice(0, 5);
      const lines = first.map(
        (a) => (a.appt_time !== '' ? `${a.appt_time} ` : '') + a.customer_name,
      );
      const source = first.map((a) => a.source).sort()[0];
      await this.notifications.notifyOwner(ownerId, {
        type: 'reminder',
        title: title(kind, due.length),
        body:
          lines.join(' · ') +
          (due.length > 5 ? ` … y ${due.length - 5} más.` : '') +
          '  Toca para ver la agenda y recordarles por WhatsApp.',
        url: URL_BY_SOURCE[source] ?? '?tab=links',
        data: { kind, date: target, count: due.length },
      });
      sent++;
    }
    return sent;
  }
}
