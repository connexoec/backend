import { Inject, Injectable } from '@nestjs/common';
import { type GymMember } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { addDays, asDate, daysBetween } from '../shared/business-time.js';
import { blankToNull, uniqueCode } from '../shared/codes.js';
import { memberState } from './gym-membership.js';
import { GymPublicService } from './gym-public.service.js';
import { GymCheckins, GymLeads, GymMembers } from './gym.tables.js';

const RECENT_CHECKIN_MS = 5 * 60_000;

export interface EnrollInput {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  planId?: string | null;
  startDate?: string | null;
  leadId?: string | null;
  source?: string | null;
  goal?: string | null;
}

const iso = (d: Date | null) => (d ? formatDateOnly(d) : null);

/** Port de las RPC del panel del gimnasio (auth.uid() = dueño). */
@Injectable()
export class GymOwnerService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly gym: GymPublicService,
    private readonly members: GymMembers,
    private readonly leads: GymLeads,
    private readonly checkins: GymCheckins,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** gym_enroll_member */
  async enroll(owner: string, input: EnrollInput) {
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    if (!name) return { ok: false, error: 'name_required' };
    if (!input.planId) return { ok: false, error: 'plan_required' };
    const plan = await this.db.gymPlan.findFirst({
      where: { id: input.planId, gym_profile_id: owner },
    });
    if (!plan) return { ok: false, error: 'plan_not_found' };

    const { date: today } = await this.gym.now(owner);
    const start = input.startDate ?? today;
    const end = addDays(start, plan.duration_days - 1);

    const [found] = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.gym_members
       WHERE gym_profile_id = ${owner}::uuid
         AND ((${phone}::text IS NOT NULL AND phone = ${phone}) OR (${email}::text IS NOT NULL AND lower(email) = ${email}))
       ORDER BY created_at LIMIT 1`;

    let member: GymMember;
    if (!found) {
      member = await this.db.gymMember.create({
        data: {
          gym_profile_id: owner,
          name,
          phone,
          email,
          member_code: await uniqueCode(
            async (c) =>
              (await this.db.gymMember.count({
                where: { gym_profile_id: owner, member_code: c },
              })) > 0,
            4,
            'G-',
          ),
          plan_id: plan.id,
          plan_name: plan.name,
          start_date: asDate(start),
          end_date: asDate(end),
          source: blankToNull(input.source) ?? 'manual',
          goal: blankToNull(input.goal),
        },
      });
      await this.members.created(member);
    } else {
      const old = await this.db.gymMember.findUniqueOrThrow({
        where: { id: found.id },
      });
      member = await this.db.gymMember.update({
        where: { id: old.id },
        data: {
          plan_id: plan.id,
          plan_name: plan.name,
          start_date: asDate(start),
          end_date: asDate(end),
          status: 'activo',
          frozen_since: null,
          phone: old.phone ?? phone,
          email: old.email ?? email,
        },
      });
      await this.members.emit('UPDATE', member, old);
    }

    if (input.leadId) {
      const rows = await this.db.gymLead.updateManyAndReturn({
        where: { id: input.leadId, gym_profile_id: owner },
        data: {
          status: 'inscrito',
          member_code: member.member_code,
          plan_id: plan.id,
          plan_name: plan.name,
        },
      });
      for (const row of rows) await this.leads.emit('UPDATE', row);
    }
    return {
      ok: true,
      id: member.id,
      member_code: member.member_code,
      start_date: start,
      end_date: end,
    };
  }

  /** gym_register_checkin */
  async checkin(owner: string, code: string | null | undefined) {
    const [found] = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.gym_members
       WHERE gym_profile_id = ${owner}::uuid AND upper(member_code) = upper(btrim(${code ?? ''})) LIMIT 1`;
    if (!found) return { ok: false, error: 'member_not_found' };
    let m = await this.db.gymMember.findUniqueOrThrow({
      where: { id: found.id },
    });
    const { date: today } = await this.gym.now(owner);
    const end = iso(m.end_date);
    const state = memberState(m.status, end, today);
    if (
      state === 'baja' ||
      state === 'congelado' ||
      state === 'vencido' ||
      state === 'sin_plan'
    ) {
      return {
        ok: false,
        error: state,
        name: m.name,
        plan_name: m.plan_name,
        end_date: end,
        member_code: m.member_code,
      };
    }
    const now = this.clock.now();
    const summary = (already: boolean) => ({
      ok: true,
      already,
      name: m.name,
      plan_name: m.plan_name,
      end_date: end,
      days_left: end === null ? null : daysBetween(end, today),
      visits: m.visits,
      state,
      member_code: m.member_code,
    });
    if (
      m.last_visit_at &&
      m.last_visit_at.getTime() > now.getTime() - RECENT_CHECKIN_MS
    )
      return summary(true);

    const checkin = await this.db.gymCheckin.create({
      data: {
        gym_profile_id: owner,
        member_id: m.id,
        member_code: m.member_code,
      },
    });
    await this.checkins.created(checkin);
    const old = m;
    m = await this.db.gymMember.update({
      where: { id: m.id },
      data: { visits: { increment: 1 }, last_visit_at: now },
    });
    await this.members.emit('UPDATE', m, old);
    return summary(false);
  }

  /** gym_renew_member */
  async renew(owner: string, memberId: string, planId?: string | null) {
    const m = await this.db.gymMember.findFirst({
      where: { id: memberId, gym_profile_id: owner },
    });
    if (!m) return { ok: false, error: 'member_not_found' };
    if (m.status === 'congelado') return { ok: false, error: 'frozen' };
    const targetPlan = planId ?? m.plan_id;
    const plan = targetPlan
      ? await this.db.gymPlan.findFirst({
          where: { id: targetPlan, gym_profile_id: owner },
        })
      : null;
    if (!plan) return { ok: false, error: 'plan_required' };

    const { date: today } = await this.gym.now(owner);
    const end = iso(m.end_date);
    const start =
      end !== null && end >= today && m.status === 'activo'
        ? addDays(end, 1)
        : today;
    const newEnd = addDays(start, plan.duration_days - 1);
    const updated = await this.db.gymMember.update({
      where: { id: m.id },
      data: {
        plan_id: plan.id,
        plan_name: plan.name,
        status: 'activo',
        frozen_since: null,
        start_date:
          start === today ? asDate(today) : (m.start_date ?? asDate(start)),
        end_date: asDate(newEnd),
      },
    });
    await this.members.emit('UPDATE', updated, m);
    return { ok: true, end_date: newEnd, plan_name: plan.name };
  }

  /** gym_set_member_freeze */
  async setFreeze(owner: string, memberId: string, freeze: boolean) {
    const m = await this.db.gymMember.findFirst({
      where: { id: memberId, gym_profile_id: owner },
    });
    if (!m) return { ok: false, error: 'member_not_found' };
    const { date: today } = await this.gym.now(owner);
    const end = iso(m.end_date);

    if (freeze) {
      if (m.status !== 'activo' || end === null || end < today)
        return { ok: false, error: 'not_active' };
      const updated = await this.db.gymMember.update({
        where: { id: m.id },
        data: { status: 'congelado', frozen_since: asDate(today) },
      });
      await this.members.emit('UPDATE', updated, m);
      return { ok: true, status: 'congelado' };
    }

    if (m.status !== 'congelado') return { ok: false, error: 'not_frozen' };
    const since = iso(m.frozen_since) ?? today;
    // end_date NULL + n = NULL en SQL.
    const newEnd =
      end === null
        ? null
        : addDays(end, Math.max(daysBetween(today, since), 0));
    const updated = await this.db.gymMember.update({
      where: { id: m.id },
      data: {
        status: 'activo',
        frozen_since: null,
        end_date: newEnd === null ? null : asDate(newEnd),
      },
    });
    await this.members.emit('UPDATE', updated, m);
    return { ok: true, status: 'activo', end_date: newEnd };
  }
}
