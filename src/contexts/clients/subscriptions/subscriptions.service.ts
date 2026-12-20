import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { PlatformAdminPolicy } from '../admin/platform-admin.guard.js';
import {
  SUBSCRIPTIONS_REPOSITORY,
  type SubscriptionsRepository,
} from './subscriptions.repository.js';

export const SubscriptionMessages = {
  invalidPlan: 'plan_type inválido. Usar mensual_pago o anual_pago',
  userNotFound: 'Usuario no encontrado',
  trialRange: 'trial_days debe estar entre 1 y 730',
  activePaid:
    'No se puede asignar trial a un cliente con suscripción de pago activa',
} as const;

const PAID_PLANS = ['mensual_pago', 'anual_pago'];
const DAY_MS = 24 * 3600 * 1000;

const campaignOrNull = (campaign: string | null | undefined) => {
  const trimmed = (campaign ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

/** Suscripciones SaaS de los clientes: trial de 6 meses y conversión a pago. */
@Injectable()
export class SubscriptionsService {
  constructor(
    @Inject(SUBSCRIPTIONS_REPOSITORY)
    private readonly subscriptions: SubscriptionsRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly admins: PlatformAdminPolicy,
  ) {}

  /** RLS owner_read_subscription / admin_read_all_subscriptions: si no, null. */
  async getForViewer(userId: string, viewerId: string | undefined) {
    if (!viewerId) return null;
    if (
      viewerId !== userId &&
      !(await this.admins.satisfies(viewerId, 'admin'))
    )
      return null;
    return this.subscriptions.findByUser(userId);
  }

  listByUsers(userIds: string[]) {
    return this.subscriptions.listByUsers(userIds);
  }

  /** create_trial_subscription (no toca una suscripción existente). */
  createTrial(
    userId: string,
    campaign: string | null | undefined,
    trialDays = 180,
  ) {
    return this.subscriptions.insertTrialIfMissing(
      userId,
      this.daysFromNow(trialDays),
      campaignOrNull(campaign),
    );
  }

  /** set_user_trial */
  async setTrial(
    userId: string,
    trialDays = 180,
    campaign: string | null | undefined = '',
  ) {
    if (trialDays < 1 || trialDays > 730)
      throw new BadRequestException(SubscriptionMessages.trialRange);
    if (!(await this.subscriptions.userExists(userId))) {
      throw new BadRequestException(SubscriptionMessages.userNotFound);
    }
    const existing = await this.subscriptions.findByUser(userId);
    if (existing?.account_status === 'active')
      throw new BadRequestException(SubscriptionMessages.activePaid);

    const endsAt = this.daysFromNow(trialDays);
    await this.subscriptions.upsertTrial(
      userId,
      endsAt,
      campaignOrNull(campaign),
    );
    return {
      ok: true,
      user_id: userId,
      trial_ends_at: endsAt,
      days: trialDays,
    };
  }

  /** convert_trial_to_paid */
  async convertToPaid(
    actorId: string,
    userId: string,
    planType: string,
    adminId?: string | null,
  ) {
    if (!PAID_PLANS.includes(planType))
      throw new BadRequestException(SubscriptionMessages.invalidPlan);
    if (!(await this.subscriptions.userExists(userId))) {
      throw new BadRequestException(SubscriptionMessages.userNotFound);
    }
    const campaign =
      (await this.subscriptions.findByUser(userId))?.source_campaign ?? null;
    const convertedAt = this.clock.now();
    await this.subscriptions.upsertPaid({
      userId,
      planType,
      campaign,
      convertedAt,
      convertedBy: adminId ?? actorId,
    });
    return {
      ok: true,
      user_id: userId,
      plan_type: planType,
      source_campaign: campaign,
      converted_at: convertedAt,
    };
  }

  /** expire_trials → cuántas suscripciones vencieron. */
  expireTrials() {
    return this.subscriptions.expireTrials(this.clock.now());
  }

  private daysFromNow(days: number) {
    return new Date(this.clock.now().getTime() + days * DAY_MS);
  }
}
