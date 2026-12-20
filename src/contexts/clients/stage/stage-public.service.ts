import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import {
  BusinessProfileService,
  settingText,
} from '../shared/business-profile.service.js';
import {
  addDays,
  asDate,
  asTime,
  clamp,
  clip,
  intSetting,
  localNow,
  validTimeZone,
} from '../shared/business-time.js';
import { blankToNull, randomCode, UNAMBIGUOUS } from '../shared/codes.js';
import { StageClassBookings, StageFans } from './stage.tables.js';
import { equalsIgnoreCase } from '../../../core/database/equals-ignore-case.js';

export const StageMessages = {
  profileRequired: 'profile_id es requerido',
  artistNotFound: 'Artista no encontrado',
  contactRequired: 'Debes proporcionar email o teléfono',
} as const;

export interface BookStageClassInput {
  classId: string;
  date?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}

const ACTIVE = ['reservada', 'asistio'];

/** Port de las RPC públicas de academias (clases con reserva) y fan base. */
@Injectable()
export class StagePublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly bookings: StageClassBookings,
    private readonly fans: StageFans,
    private readonly profiles: BusinessProfileService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** join_stage_fanbase → id */
  async joinFanbase(
    profileId: string,
    input: {
      name?: string | null;
      email?: string | null;
      phone?: string | null;
      sourceCampaign?: string | null;
    },
  ): Promise<string> {
    if (!(await this.db.authUser.count({ where: { id: profileId } }))) {
      throw new BadRequestException(StageMessages.artistNotFound);
    }
    if (!blankToNull(input.email) && !blankToNull(input.phone)) {
      throw new BadRequestException(StageMessages.contactRequired);
    }
    const fan = await this.db.stageFan.create({
      data: {
        profile_id: profileId,
        name: blankToNull(input.name),
        email: blankToNull(input.email),
        phone: blankToNull(input.phone),
        source_campaign: blankToNull(input.sourceCampaign),
      },
    });
    await this.fans.created(fan);
    return fan.id;
  }

  /** get_stage_class_availability → { booked: { "classId|fecha": n } } */
  async availability(
    stageId: string,
    from?: string | null,
    to?: string | null,
  ) {
    if ((await this.plan(stageId)) !== 'ultra' || !from || !to)
      return { booked: {} };
    const end = to < addDays(from, 60) ? to : addDays(from, 60);
    const rows = await this.db.stageClassBooking.groupBy({
      by: ['class_id', 'class_date'],
      where: {
        stage_profile_id: stageId,
        status: { in: ACTIVE },
        class_date: { gte: asDate(from), lte: asDate(end) },
      },
      _count: { _all: true },
    });
    return {
      booked: Object.fromEntries(
        rows.map((r) => [
          `${r.class_id ?? ''}|${formatDateOnly(r.class_date)}`,
          r._count._all,
        ]),
      ),
    };
  }

  /** book_stage_class */
  async book(stageId: string, input: BookStageClassInput) {
    if ((await this.plan(stageId)) !== 'ultra')
      return { ok: false, error: 'booking_unavailable' };
    const settings = await this.settings(stageId);
    if (settingText(settings.bookingEnabled) === 'false')
      return { ok: false, error: 'booking_unavailable' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };

    const cls = await this.db.stageClass.findFirst({
      where: { id: input.classId, stage_profile_id: stageId, is_active: true },
    });
    if (!cls) return { ok: false, error: 'class_unavailable' };

    const now = localNow(this.clock.now(), validTimeZone(settings.timezone));
    const ahead = clamp(intSetting(settings.bookingDaysAhead, 14), 1, 60);
    const date = input.date;
    if (!date || date < now.date || date > addDays(now.date, ahead)) {
      return { ok: false, error: 'date_out_of_range' };
    }
    if (asDate(date).getUTCDay() !== cls.day_of_week)
      return { ok: false, error: 'wrong_day' };
    if (date === now.date && asTime(cls.start_time) <= now.time)
      return { ok: false, error: 'class_started' };

    return this.db.$transaction(async (tx) => {
      // pg_advisory_xact_lock(hashtextextended(class_id || fecha, 0))
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${cls.id + date}, 0))`;
      const sameClass = {
        class_id: cls.id,
        class_date: asDate(date),
        status: { in: ACTIVE },
      };
      const contact = [
        ...(phone ? [{ customer_phone: phone }] : []),
        ...(email
          ? [
              {
                customer_email: equalsIgnoreCase(email),
              },
            ]
          : []),
      ];
      if (
        await tx.stageClassBooking.count({
          where: { ...sameClass, OR: contact },
        })
      ) {
        return { ok: false, error: 'already_booked' };
      }
      if (
        cls.capacity !== null &&
        (await tx.stageClassBooking.count({ where: sameClass })) >= cls.capacity
      ) {
        return { ok: false, error: 'class_full' };
      }
      let code: string;
      do {
        code = randomCode(UNAMBIGUOUS, 6);
      } while (
        await tx.stageClassBooking.count({
          where: { stage_profile_id: stageId, confirmation_code: code },
        })
      );

      const row = await tx.stageClassBooking.create({
        data: {
          stage_profile_id: stageId,
          class_id: cls.id,
          class_name: cls.name,
          class_date: asDate(date),
          start_time: cls.start_time,
          teacher_name: cls.teacher_name,
          customer_name: name.slice(0, 120),
          customer_phone: clip(phone, 40),
          customer_email: clip(email, 160),
          confirmation_code: code,
          notes: clip(blankToNull(input.notes), 500),
        },
      });
      await this.bookings.created(row);
      return {
        ok: true,
        confirmation_code: code,
        class_name: cls.name,
        class_date: date,
        start_time: cls.start_time,
        teacher_name: cls.teacher_name,
      };
    });
  }

  /** get_stage_booking_status */
  async bookingStatus(stageId: string, code: string | null | undefined) {
    const b = await this.findByCode(stageId, code);
    if (!b) return { found: false };
    return {
      found: true,
      code: b.confirmation_code,
      status: b.status,
      class_name: b.class_name,
      class_date: formatDateOnly(b.class_date),
      start_time: b.start_time,
      teacher_name: b.teacher_name,
      customer_name: b.customer_name,
    };
  }

  /** cancel_stage_booking */
  async cancel(stageId: string, code: string | null | undefined) {
    const b = await this.findByCode(stageId, code);
    if (!b) return { ok: false, error: 'not_found' };
    if (b.status !== 'reservada')
      return { ok: false, error: 'not_cancellable' };

    const settings = await this.settings(stageId);
    const hours = clamp(intSetting(settings.cancelHours, 2), 0, 168);
    const now = localNow(this.clock.now(), validTimeZone(settings.timezone));
    // Ambos como "timestamp sin zona" en la hora local de la academia.
    const starts = Date.parse(
      `${formatDateOnly(b.class_date)}T${asTime(b.start_time)}Z`,
    );
    const nowLocal = Date.parse(`${now.date}T${now.time}Z`);
    if (nowLocal > starts - hours * 3_600_000)
      return { ok: false, error: 'too_late', hours };

    const updated = await this.db.stageClassBooking.update({
      where: { id: b.id },
      data: { status: 'cancelada' },
    });
    await this.bookings.emit('UPDATE', updated, b);
    return { ok: true };
  }

  private findByCode(stageId: string, code: string | null | undefined) {
    return this.db.stageClassBooking.findFirst({
      where: {
        stage_profile_id: stageId,
        confirmation_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
  }

  /** _stage_plan */
  private plan(stageId: string) {
    return this.profiles.tier(stageId);
  }

  /** _stage_settings */
  private settings(stageId: string) {
    return this.profiles.settings(stageId, 'stage_settings');
  }
}
