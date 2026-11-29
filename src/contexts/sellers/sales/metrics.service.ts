import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import type { ProfileRecord } from '../profiles/profile.types.js';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import { ROLES, TIERS } from '../shared/sellers.constants.js';
import { SALES_REPOSITORY, type SalesRepository } from './sales.repository.js';

export interface Metrics {
  rate: number;
  base: number;
  level: string;
  salesCount?: number;
  annualSalesCount: number;
  annualSalesGoal?: number;
  baseUnlocked?: boolean;
}

type MetricsSubject = Pick<
  ProfileRecord,
  'id' | 'role' | 'tier' | 'tier_start_date' | 'is_certified'
>;

/**
 * Port de `calcMetrics` (dataService.js). Mismos umbrales, tasas y orden de
 * evaluación. Las fechas de corte usan el inicio del mes en la zona horaria del
 * proceso (TZ), igual que el navegador del usuario en el original.
 */
@Injectable()
export class MetricsService {
  constructor(
    @Inject(SALES_REPOSITORY) private readonly sales: SalesRepository,
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async forProfileId(id: string): Promise<Metrics | null> {
    const profile = await this.profiles.findById(id);
    return profile ? this.calculate(profile) : null;
  }

  async calculate(user: MetricsSubject): Promise<Metrics> {
    if (!user.is_certified) {
      return {
        rate: 0,
        base: 0,
        level: 'BLOQUEADO',
        annualSalesCount: 0,
        baseUnlocked: false,
      };
    }

    const monthStart = this.monthStart();
    const since =
      user.tier_start_date && user.tier_start_date > monthStart
        ? user.tier_start_date
        : monthStart;
    const countSince = (sellerIds: string[]) =>
      this.sales.count({ sellerIds, since });
    const countAnnual = (sellerIds: string[]) =>
      this.sales
        .count({ sellerIds, since: monthStart, planTypeContains: 'ANUAL' })
        .catch(() => 0);

    if (user.tier) {
      const roleTiers =
        user.role === ROLES.SELLER ? TIERS.SELLER : TIERS.DISTRIBUTOR;
      const manual = roleTiers.find((t) => t.id === user.tier);
      if (manual) {
        let annual = 0;
        if (user.role === ROLES.SELLER) {
          const total = await countSince([user.id]).catch(() => 0);
          annual = await countAnnual([user.id]);
          if (total >= 50) {
            return withGoal({
              rate: 0.09,
              base: 350,
              level: 'VENDEDOR ULTRA',
              salesCount: total,
              annualSalesCount: annual,
            });
          }
          if (total >= 31) {
            return withGoal({
              rate: 0.07,
              base: 250,
              level: 'VENDEDOR PRO',
              salesCount: total,
              annualSalesCount: annual,
            });
          }
        } else if (user.role === ROLES.DISTRIBUTOR) {
          annual = await this.teamIds(user.id)
            .then(countAnnual)
            .catch(() => 0);
        }
        return withGoal({
          rate: manual.rate,
          base: manual.base,
          level: manual.label,
          salesCount: 0,
          annualSalesCount: annual,
        });
      }
    }

    if (user.role === ROLES.SELLER) {
      const total = await countSince([user.id]).catch(() => 0);
      const annual = await countAnnual([user.id]);
      return total >= 50
        ? withGoal({
            rate: 0.09,
            base: 350,
            level: 'VENDEDOR ULTRA',
            salesCount: total,
            annualSalesCount: annual,
          })
        : withGoal({
            rate: 0.07,
            base: 250,
            level: 'VENDEDOR PRO',
            salesCount: total,
            annualSalesCount: annual,
          });
    }

    if (user.role === ROLES.DISTRIBUTOR) {
      let total = 0;
      let annual = 0;
      try {
        const ids = await this.teamIds(user.id);
        total = await countSince(ids);
        annual = await countAnnual(ids);
      } catch {
        // El original seguía con 0 si fallaba la consulta.
      }
      if (total >= 300)
        return withGoal({
          rate: 0.18,
          base: 850,
          level: 'DISTRIBUIDOR 3',
          salesCount: total,
          annualSalesCount: annual,
        });
      if (total >= 200)
        return withGoal({
          rate: 0.15,
          base: 700,
          level: 'DISTRIBUIDOR 2',
          salesCount: total,
          annualSalesCount: annual,
        });
      return withGoal({
        rate: 0.12,
        base: 500,
        level: 'DISTRIBUIDOR 1',
        salesCount: total,
        annualSalesCount: annual,
      });
    }

    return withGoal({
      rate: 0,
      base: 0,
      level: 'SUPER ADMIN',
      annualSalesCount: 0,
      baseUnlocked: true,
    });
  }

  private async teamIds(id: string): Promise<string[]> {
    return [id, ...(await this.profiles.childIds(id))];
  }

  private monthStart(): Date {
    const now = this.clock.now();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
}

/**
 * La función `cache()` del original: asigna la meta mensual de ventas anuales
 * según el nivel y recalcula `baseUnlocked`. Se replica también su efecto en
 * SUPER ADMIN (meta 8, baseUnlocked queda en false).
 */
export function withGoal(data: Metrics): Metrics {
  const level = data.level.toUpperCase();
  const goal = level.includes('ULTRA')
    ? 13
    : level.includes('DISTRIBUIDOR 1')
      ? 25
      : level.includes('DISTRIBUIDOR 2')
        ? 50
        : level.includes('DISTRIBUIDOR 3')
          ? 75
          : 8;

  if (data.level !== 'BLOQUEADO') {
    data.annualSalesGoal = goal;
    data.baseUnlocked = (data.annualSalesCount || 0) >= goal;
  }
  return data;
}
