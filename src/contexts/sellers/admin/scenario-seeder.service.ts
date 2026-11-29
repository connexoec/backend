import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import type { ProfileRecord } from '../profiles/profile.types.js';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import type { NewSale } from '../sales/sale.types.js';
import {
  SALES_REPOSITORY,
  type SalesRepository,
} from '../sales/sales.repository.js';
import {
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../shared/password-hasher.js';
import {
  DEFAULT_MEMBER_PASSWORD,
  ROLES,
  SEDE_ECUADOR,
} from '../shared/sellers.constants.js';
import { DataPurgeService } from './data-purge.service.js';

/** Fuente de aleatoriedad inyectable (Math.random en producción). */
export const RANDOM = Symbol('RANDOM');
export type Random = () => number;

const CUSTOMER_NAMES = [
  'Sofia Ruiz',
  'Elena Castro',
  'Maria Silva',
  'Laura Gomez',
  'Ana Torres',
  'Lucia Diaz',
  'Camila Rios',
  'Valeria Perez',
  'Diana Vega',
  'Paula Mora',
];

/**
 * Port de dataService.seedCompleteScenario: purga y crea 2 vendedores directos y
 * 3 distribuidores (D1, D2, D3) con sus equipos y 3 meses de ventas. Mismos
 * volúmenes, precios y billeteras que el original. Las ventas llevan la nota
 * "Escenario prueba completo.", así que no generan avisos (como el trigger).
 */
@Injectable()
export class ScenarioSeederService {
  constructor(
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    @Inject(SALES_REPOSITORY) private readonly sales: SalesRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(RANDOM) private readonly random: Random,
    private readonly purge: DataPurgeService,
  ) {}

  async seed(adminId: string | null) {
    await this.purge.purgeAll();

    const now = this.clock.now();
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const passwordHash = await this.hasher.hash(DEFAULT_MEMBER_PASSWORD);
    const parent = adminId || null;

    const createProfile = (data: {
      full_name: string;
      email: string;
      role: string;
      tier: string;
      parent_id: string | null;
    }) =>
      this.profiles.create({
        ...data,
        password_hash: passwordHash,
        tier_start_date: thisMonth,
        is_certified: true,
        wallet_balance: 0,
        sede_asignada: SEDE_ECUADOR,
      });

    const makeSale = (
      sellerId: string,
      planKey: string,
      annual: boolean,
      monthOffset = 0,
    ): NewSale => {
      const amount = planKey === 'PRO' ? (annual ? 97 : 9) : annual ? 197 : 17;
      const name =
        CUSTOMER_NAMES[Math.floor(this.random() * CUSTOMER_NAMES.length)];
      // En el mes en curso las ventas no pueden ser futuras: entre el día 1 y hoy.
      const day =
        monthOffset === 0
          ? Math.floor(this.random() * now.getDate()) + 1
          : Math.floor(this.random() * 28) + 1;
      return {
        seller_id: sellerId,
        plan_type: `${planKey} ${annual ? 'ANUAL' : 'MENSUAL'}`,
        amount,
        commission_earned: amount * 0.07,
        customer_name: name,
        customer_phone: `+593 9${Math.floor(this.random() * 89999999 + 10000000)}`,
        customer_email: `${name.toLowerCase().replace(/\s+/g, '')}${Math.floor(this.random() * 9999)}@gmail.com`,
        customer_notes: 'Escenario prueba completo.',
        status: 'COMPLETED',
        sede_id: SEDE_ECUADOR,
        created_at: new Date(
          now.getFullYear(),
          now.getMonth() - monthOffset,
          day,
        ),
      };
    };

    const seller = async (
      full_name: string,
      email: string,
      parentId: string | null,
      monthly: number,
      annual: number,
    ): Promise<{ profile: ProfileRecord; sales: NewSale[] }> => {
      const profile = await createProfile({
        full_name,
        email,
        role: ROLES.SELLER,
        tier: 'PRO',
        parent_id: parentId,
      });
      const sales: NewSale[] = [];
      for (let i = 0; i < monthly; i++)
        sales.push(makeSale(profile.id, 'PRO', false));
      for (let i = 0; i < annual; i++)
        sales.push(makeSale(profile.id, i % 2 === 0 ? 'PRO' : 'ULTRA', true));
      // Historial: los 2 meses anteriores al ~50 % del volumen.
      for (let month = 1; month <= 2; month++) {
        for (let i = 0; i < Math.ceil(monthly / 2); i++)
          sales.push(makeSale(profile.id, 'PRO', false, month));
        for (let i = 0; i < Math.ceil(annual / 2); i++) {
          sales.push(
            makeSale(profile.id, i % 2 === 0 ? 'PRO' : 'ULTRA', true, month),
          );
        }
      }
      await this.sales.createMany(sales);
      await this.profiles.update(profile.id, {
        wallet_balance: sumBy(sales, (s) => s.commission_earned),
      });
      return { profile, sales };
    };

    const distributor = async (
      n: 1 | 2 | 3,
      members: number,
      monthly: number,
      annual: number,
      rate: number,
    ) => {
      const profile = await createProfile({
        full_name: `Distribuidor ${n}`,
        email: `distribuidor${n}@connexo.ec`,
        role: ROLES.DISTRIBUTOR,
        tier: `D${n}`,
        parent_id: parent,
      });
      let wallet = 0;
      for (let i = 1; i <= members; i++) {
        const { sales } = await seller(
          `Vendedor D${n}-${i}`,
          `vendedor.d${n}.${i}@connexo.ec`,
          profile.id,
          monthly,
          annual,
        );
        wallet += sumBy(sales, (s) => (s.amount ?? 0) * rate);
      }
      await this.profiles.update(profile.id, { wallet_balance: wallet });
      return profile;
    };

    const { profile: v1 } = await seller(
      'Vendedor 1 — PRO',
      'vendedor1.pro@connexo.ec',
      parent,
      6,
      8,
    );
    const { profile: v2 } = await seller(
      'Vendedor 2 — ULTRA',
      'vendedor2.ultra@connexo.ec',
      parent,
      40,
      13,
    );
    await this.profiles.update(v2.id, { tier: 'ULTRA' });

    return {
      vendedor1: v1,
      vendedor2: v2,
      distribuidor1: await distributor(1, 3, 25, 9, 0.12),
      distribuidor2: await distributor(2, 5, 31, 11, 0.15),
      distribuidor3: await distributor(3, 10, 21, 10, 0.18),
    };
  }
}

function sumBy<T>(items: T[], pick: (item: T) => number | undefined): number {
  return items.reduce((acc, item) => acc + (pick(item) ?? 0), 0);
}
