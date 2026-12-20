import { Injectable } from '@nestjs/common';
import type { Subscription } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

export type SubscriptionRow = Subscription;

export interface SubscriptionsRepository {
  findByUser(userId: string): Promise<SubscriptionRow | null>;
  listByUsers(userIds: string[]): Promise<SubscriptionRow[]>;
  userExists(userId: string): Promise<boolean>;
  /** INSERT … ON CONFLICT (user_id) DO NOTHING */
  insertTrialIfMissing(
    userId: string,
    endsAt: Date,
    campaign: string | null,
  ): Promise<void>;
  /** INSERT … ON CONFLICT (user_id) DO UPDATE (set_user_trial). */
  upsertTrial(
    userId: string,
    endsAt: Date,
    campaign: string | null,
  ): Promise<void>;
  /** INSERT … ON CONFLICT (user_id) DO UPDATE (convert_trial_to_paid). */
  upsertPaid(data: {
    userId: string;
    planType: string;
    campaign: string | null;
    convertedAt: Date;
    convertedBy: string | null;
  }): Promise<void>;
  /** Vence los trials pasados y desactiva sus perfiles; devuelve cuántos vencieron. */
  expireTrials(now: Date): Promise<number>;
}

export const SUBSCRIPTIONS_REPOSITORY = Symbol('SUBSCRIPTIONS_REPOSITORY');

const TRIAL = { account_status: 'trial', plan_type: 'trial_6m' } as const;

@Injectable()
export class PrismaSubscriptionsRepository implements SubscriptionsRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  findByUser(userId: string) {
    return this.db.subscription.findUnique({ where: { user_id: userId } });
  }

  listByUsers(userIds: string[]) {
    return this.db.subscription.findMany({
      where: { user_id: { in: userIds } },
    });
  }

  async userExists(userId: string) {
    return (await this.db.authUser.count({ where: { id: userId } })) > 0;
  }

  async insertTrialIfMissing(
    userId: string,
    endsAt: Date,
    campaign: string | null,
  ) {
    await this.db.subscription.createMany({
      data: {
        user_id: userId,
        ...TRIAL,
        trial_ends_at: endsAt,
        source_campaign: campaign,
      },
      skipDuplicates: true,
    });
  }

  async upsertTrial(userId: string, endsAt: Date, campaign: string | null) {
    await this.db.subscription.upsert({
      where: { user_id: userId },
      create: {
        user_id: userId,
        ...TRIAL,
        trial_ends_at: endsAt,
        source_campaign: campaign,
      },
      // COALESCE(campaña nueva, campaña anterior)
      update: {
        ...TRIAL,
        trial_ends_at: endsAt,
        ...(campaign !== null && { source_campaign: campaign }),
      },
    });
  }

  async upsertPaid(data: {
    userId: string;
    planType: string;
    campaign: string | null;
    convertedAt: Date;
    convertedBy: string | null;
  }) {
    const paid = {
      account_status: 'active',
      plan_type: data.planType,
      trial_ends_at: null,
      converted_at: data.convertedAt,
      converted_by: data.convertedBy,
    };
    await this.db.subscription.upsert({
      where: { user_id: data.userId },
      create: { user_id: data.userId, ...paid, source_campaign: data.campaign },
      // COALESCE(subscriptions.source_campaign, v_campaign): la existente se conserva.
      update: paid,
    });
  }

  async expireTrials(now: Date) {
    return this.db.$transaction(async (tx) => {
      const { count } = await tx.subscription.updateMany({
        where: {
          account_status: 'trial',
          trial_ends_at: { not: null, lt: now },
        },
        data: { account_status: 'expired' },
      });
      const expired = await tx.subscription.findMany({
        where: { account_status: 'expired' },
        select: { user_id: true },
      });
      await tx.profile.updateMany({
        where: { id: { in: expired.map((s) => s.user_id) }, is_active: true },
        data: { is_active: false },
      });
      return count;
    });
  }
}
