import { AppointmentRemindersService } from '../../src/contexts/clients/reminders/appointment-reminders.service.js';
import {
  type ClientsTestContext,
  createClientsApp,
  insertAuthUser,
  resetClientsDb,
} from '../support/clients.js';

const localDate = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(
    new Date(Date.now() + days * 86_400_000),
  );
const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** send_appointment_reminders: resumen por dueño, una vez por día y tipo. */
describe('Clients · recordatorios de citas (e2e)', () => {
  let ctx: ClientsTestContext;
  let reminders: AppointmentRemindersService;
  let oid: string;

  beforeAll(async () => {
    ctx = await createClientsApp();
    reminders = ctx.app.get(AppointmentRemindersService);
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetClientsDb(ctx.db);
    oid = await insertAuthUser(ctx.db, { email: 'barber@x.ec' });
  });

  it('agrupa las citas abiertas de mañana (máx. 5 en el texto) y no repite el aviso', async () => {
    const tomorrow = localDate(1);
    const times = ['16:00', '09:00', '10:00', '11:00', '12:00', '13:00'];
    for (const [i, t] of times.entries()) {
      await ctx.db.barberReservation.create({
        data: {
          barber_id: oid,
          customer_name: `C${i}`,
          reservation_date: asDate(tomorrow),
          reservation_time: t,
          confirmation_code: `CODE${i}`,
        },
      });
    }
    await ctx.db.barberReservation.create({
      data: {
        barber_id: oid,
        customer_name: 'Cancelado',
        reservation_date: asDate(tomorrow),
        reservation_time: '08:00',
        confirmation_code: 'CODEX',
        status: 'cancelada',
      },
    });

    expect(await reminders.run('vispera')).toBe(1);
    const n = await ctx.db.notification.findFirstOrThrow({
      where: { user_id: oid, type: 'reminder' },
    });
    expect(n).toMatchObject({
      title: 'Mañana tienes 6 citas 📅',
      body: '09:00 C1 · 10:00 C2 · 11:00 C3 · 12:00 C4 · 13:00 C5 … y 1 más.  Toca para ver la agenda y recordarles por WhatsApp.',
      url: '?tab=barber_reservations',
      data: { kind: 'vispera', date: tomorrow, count: 6 },
    });

    // Sin forzar, fuera de las 7:00 y 18:00 locales no envía; forzado sí reenvía.
    expect(await reminders.run('vispera')).toBe(1);
    expect(
      await ctx.db.appointmentReminderLog.count({ where: { owner_id: oid } }),
    ).toBe(1);
    // Sin citas hoy: no hay aviso de "dia".
    expect(await reminders.run('dia')).toBe(0);
  });
});
