import { Inject, Injectable } from '@nestjs/common';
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
  daysBetween,
  intSetting,
  localNow,
  validTimeZone,
} from '../shared/business-time.js';
import { blankToNull, uniqueCode } from '../shared/codes.js';
import { memberState } from './gym-membership.js';
import { GymBookings, GymLeads } from './gym.tables.js';
import { equalsIgnoreCase } from '../../../core/database/equals-ignore-case.js';

const ACTIVE = ['reservada', 'asistio'];
const REQUEST_TYPES = ['prueba', 'inscripcion', 'consulta'];
const HOUR = 3_600_000;

export interface GymRequestInput {
  requestType?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  planId?: string | null;
  preferredDate?: string | null;
  goal?: string | null;
  notes?: string | null;
  memberCode?: string | null;
  sourceCampaign?: string | null;
}

export interface BookGymClassInput {
  classId: string;
  date?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  memberCode?: string | null;
  notes?: string | null;
}

/** Port de las RPC públicas del gimnasio. */
@Injectable()
export class GymPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly profiles: BusinessProfileService,
    private readonly bookings: GymBookings,
    private readonly leads: GymLeads,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** `_gym_now(gym)` */
  async now(gymId: string) {
    const settings = await this.profiles.settings(gymId, 'gym_settings');
    return {
      settings,
      ...localNow(this.clock.now(), validTimeZone(settings.timezone)),
    };
  }

  /** place_gym_request */
  async placeRequest(gymId: string, input: GymRequestInput) {
    if (!(await this.db.authUser.count({ where: { id: gymId } })))
      return { ok: false, error: 'gym_not_found' };
    const type = blankToNull(input.requestType) ?? 'prueba';
    if (!REQUEST_TYPES.includes(type)) return { ok: false, error: 'bad_type' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    if (type === 'prueba') {
      const settings = await this.profiles.settings(gymId, 'gym_settings');
      if (settingText(settings.trialEnabled) === 'false')
        return { ok: false, error: 'trial_disabled' };
    }
    const recent = await this.db.gymLead.count({
      where: {
        gym_profile_id: gymId,
        created_at: { gt: new Date(this.clock.now().getTime() - HOUR) },
        OR: [
          ...(phone ? [{ phone }] : []),
          ...(email ? [{ email: equalsIgnoreCase(email) }] : []),
        ],
      },
    });
    if (recent >= 5) return { ok: false, error: 'rate_limited' };

    const plan = input.planId
      ? await this.db.gymPlan.findFirst({
          where: {
            id: input.planId,
            gym_profile_id: gymId,
            is_available: true,
          },
        })
      : null;
    const code = await uniqueCode(
      async (c) =>
        (await this.db.gymLead.count({
          where: { gym_profile_id: gymId, tracking_code: c },
        })) > 0,
      6,
    );
    const lead = await this.db.gymLead.create({
      data: {
        gym_profile_id: gymId,
        tracking_code: code,
        request_type: type,
        name: name.slice(0, 120),
        phone: clip(phone, 40),
        email: clip(email, 160),
        plan_id: plan?.id ?? null,
        plan_name: plan?.name ?? null,
        preferred_date: clip(blankToNull(input.preferredDate), 40),
        goal: clip(blankToNull(input.goal), 120),
        notes: clip(blankToNull(input.notes), 1000),
        member_code: blankToNull(input.memberCode)?.toUpperCase() ?? null,
        source_campaign: clip(blankToNull(input.sourceCampaign), 80),
      },
    });
    await this.leads.created(lead);
    return { ok: true, tracking_code: code };
  }

  /** get_gym_request_status */
  async requestStatus(gymId: string, code: string | null | undefined) {
    const l = await this.db.gymLead.findFirst({
      where: {
        gym_profile_id: gymId,
        tracking_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!l) return { found: false };
    const plan = l.plan_id
      ? await this.db.gymPlan.findFirst({
          where: { id: l.plan_id, is_available: true },
        })
      : null;
    return {
      found: true,
      code: l.tracking_code,
      request_type: l.request_type,
      status: l.status,
      plan_name: l.plan_name,
      preferred_date: l.preferred_date,
      plan_amount: plan
        ? plan.price.plus(plan.enrollment_fee).toNumber()
        : null,
      admin_note: l.admin_note,
      member_code: l.member_code,
      client_name: l.name,
    };
  }

  /** get_gym_member (solo planes pro/ultra) */
  async member(gymId: string, identifier: string | null | undefined) {
    const id = blankToNull(identifier);
    if (!id || (await this.profiles.tier(gymId)) === 'conecta')
      return { found: false };
    const [m] = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.gym_members
       WHERE gym_profile_id = ${gymId}::uuid
         AND (upper(member_code) = upper(${id}) OR lower(email) = lower(${id}) OR phone = ${id})
       ORDER BY created_at LIMIT 1`;
    if (!m) return { found: false };
    const row = await this.db.gymMember.findUniqueOrThrow({
      where: { id: m.id },
    });
    const { date: today } = await this.now(gymId);
    const plan = row.plan_id
      ? await this.db.gymPlan.findFirst({
          where: { id: row.plan_id, is_available: true },
          select: { price: true },
        })
      : null;
    const end = row.end_date ? formatDateOnly(row.end_date) : null;
    return {
      found: true,
      member_code: row.member_code,
      name: row.name,
      plan_price: plan ? plan.price.toNumber() : null,
      plan_name: row.plan_name,
      start_date: row.start_date ? formatDateOnly(row.start_date) : null,
      end_date: end,
      days_left: end === null ? null : daysBetween(end, today),
      state: memberState(row.status, end, today),
      is_vip: row.is_vip,
      discount_percent: row.discount_percent.toNumber(),
      benefits: row.benefits,
      visits: row.visits,
      last_visit_at: row.last_visit_at,
      phone: row.phone,
      email: row.email,
    };
  }

  /** get_gym_class_availability */
  async availability(gymId: string, from?: string | null, to?: string | null) {
    if ((await this.profiles.tier(gymId)) !== 'ultra' || !from || !to)
      return { booked: {} };
    const limit = addDays(from, 60);
    const rows = await this.db.gymBooking.groupBy({
      by: ['class_id', 'class_date'],
      where: {
        gym_profile_id: gymId,
        status: { in: ACTIVE },
        class_date: { gte: asDate(from), lte: asDate(to < limit ? to : limit) },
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

  /** book_gym_class */
  async book(gymId: string, input: BookGymClassInput) {
    if ((await this.profiles.tier(gymId)) !== 'ultra')
      return { ok: false, error: 'booking_unavailable' };
    const { settings, date: today, time: nowTime } = await this.now(gymId);
    if (settingText(settings.bookingEnabled) === 'false')
      return { ok: false, error: 'booking_unavailable' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    const memberCode = blankToNull(input.memberCode)?.toUpperCase() ?? null;
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };

    const cls = await this.db.gymClass.findFirst({
      where: { id: input.classId, gym_profile_id: gymId, is_active: true },
    });
    if (!cls) return { ok: false, error: 'class_unavailable' };

    const ahead = clamp(intSetting(settings.bookingDaysAhead, 14), 1, 60);
    const date = input.date;
    if (!date || date < today || date > addDays(today, ahead))
      return { ok: false, error: 'date_out_of_range' };
    if (asDate(date).getUTCDay() !== cls.day_of_week)
      return { ok: false, error: 'wrong_day' };
    if (date === today && asTime(cls.start_time) <= nowTime)
      return { ok: false, error: 'class_started' };

    if (memberCode) {
      const [m] = await this.db.$queryRaw<
        { status: string; end_date: Date | null }[]
      >`
        SELECT status, end_date FROM public.gym_members
         WHERE gym_profile_id = ${gymId}::uuid AND upper(member_code) = ${memberCode} LIMIT 1`;
      if (!m) return { ok: false, error: 'member_not_found' };
      const state = memberState(
        m.status,
        m.end_date ? formatDateOnly(m.end_date) : null,
        today,
      );
      if (state !== 'activo' && state !== 'por_vencer')
        return { ok: false, error: 'membership_inactive' };
    } else if (settingText(settings.membersOnly) === 'true') {
      return { ok: false, error: 'members_only' };
    }

    return this.db.$transaction(async (tx) => {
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
        ...(memberCode ? [{ member_code: memberCode }] : []),
      ];
      if (await tx.gymBooking.count({ where: { ...sameClass, OR: contact } })) {
        return { ok: false, error: 'already_booked' };
      }
      if (
        cls.capacity !== null &&
        (await tx.gymBooking.count({ where: sameClass })) >= cls.capacity
      ) {
        return { ok: false, error: 'class_full' };
      }
      const code = await uniqueCode(
        async (c) =>
          (await tx.gymBooking.count({
            where: { gym_profile_id: gymId, confirmation_code: c },
          })) > 0,
        6,
      );
      const row = await tx.gymBooking.create({
        data: {
          gym_profile_id: gymId,
          class_id: cls.id,
          class_name: cls.name,
          class_date: asDate(date),
          start_time: cls.start_time,
          coach_name: cls.coach_name,
          customer_name: name.slice(0, 120),
          customer_phone: clip(phone, 40),
          customer_email: clip(email, 160),
          member_code: memberCode,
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
        coach_name: cls.coach_name,
      };
    });
  }

  /** get_gym_booking_status */
  async bookingStatus(gymId: string, code: string | null | undefined) {
    const b = await this.findBooking(gymId, code);
    if (!b) return { found: false };
    return {
      found: true,
      code: b.confirmation_code,
      status: b.status,
      class_name: b.class_name,
      class_date: formatDateOnly(b.class_date),
      start_time: b.start_time,
      coach_name: b.coach_name,
      customer_name: b.customer_name,
    };
  }

  /** cancel_gym_booking */
  async cancel(gymId: string, code: string | null | undefined) {
    const b = await this.findBooking(gymId, code);
    if (!b) return { ok: false, error: 'not_found' };
    if (b.status !== 'reservada')
      return { ok: false, error: 'not_cancellable' };
    const { settings, date, time } = await this.now(gymId);
    const hours = clamp(intSetting(settings.cancelHours, 2), 0, 168);
    const starts = Date.parse(
      `${formatDateOnly(b.class_date)}T${asTime(b.start_time)}Z`,
    );
    if (Date.parse(`${date}T${time}Z`) > starts - hours * HOUR)
      return { ok: false, error: 'too_late', hours };
    const updated = await this.db.gymBooking.update({
      where: { id: b.id },
      data: { status: 'cancelada' },
    });
    await this.bookings.emit('UPDATE', updated, b);
    return { ok: true };
  }

  private findBooking(gymId: string, code: string | null | undefined) {
    return this.db.gymBooking.findFirst({
      where: {
        gym_profile_id: gymId,
        confirmation_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
  }
}
