import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import {
  DEFAULT_PROFILE_TYPE,
  ROLES,
  SEDE_ECUADOR,
} from '../shared/sellers.constants.js';
import { SellersEvents } from '../shared/sellers.events.js';
import { MetricsService } from './metrics.service.js';
import {
  basePrice,
  type BillingCycle,
  commission,
  planLabel,
  saleNotes,
} from './sale-pricing.js';
import type { NewSale, SaleChanges, SaleRecord } from './sale.types.js';
import type { SaleCreatedEvent } from './sales.events.js';
import { SALES_REPOSITORY, type SalesRepository } from './sales.repository.js';

export interface RegisterSaleInput {
  userId: string;
  planKey: string;
  billingCycle?: BillingCycle;
  sedeId?: string | null;
  customer: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    company?: string | null;
    notes?: string | null;
    profileType?: string | null;
  };
}

/** Casos de uso de ventas (antes dataService.registerSale/getSales/…). */
@Injectable()
export class SalesService {
  constructor(
    @Inject(SALES_REPOSITORY) private readonly sales: SalesRepository,
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly metrics: MetricsService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * registerSale: la comisión se calcula con la tasa real del vendedor (antes de
   * contar esta venta), se suma a su billetera y, si su padre es un distribuidor
   * certificado, el padre gana `precio × su tasa` (override).
   */
  async register(input: RegisterSaleInput): Promise<SaleRecord> {
    const seller = await this.profiles.findById(input.userId);
    if (!seller) throw new NotFoundException('Vendedor no encontrado');

    const cycle: BillingCycle =
      input.billingCycle === 'monthly' ? 'monthly' : 'annually';
    const price = basePrice(input.planKey, cycle);
    const { rate } = await this.metrics.calculate(seller);
    const earned = commission(input.planKey, price, seller.is_certified, rate);

    const newSale: NewSale = {
      seller_id: seller.id,
      plan_type: planLabel(input.planKey, cycle),
      amount: price,
      commission_earned: earned,
      customer_name: input.customer.name ?? null,
      customer_phone: input.customer.phone ?? null,
      customer_email: input.customer.email || null,
      customer_company: input.customer.company || null,
      customer_notes: saleNotes(
        input.planKey,
        cycle,
        input.customer.notes,
        this.clock.now(),
      ),
      status: 'COMPLETED',
      sede_id: input.sedeId || SEDE_ECUADOR,
      profile_type: input.customer.profileType || DEFAULT_PROFILE_TYPE,
    };

    const sale = await this.sales.create(newSale);
    await this.events.emitAsync(SellersEvents.SaleCreated, {
      sale,
    } satisfies SaleCreatedEvent);

    if (earned > 0) await this.profiles.incrementWallet(seller.id, earned);
    await this.payDistributorOverride(seller.parent_id, price);

    return sale;
  }

  list(sellerId: string, since?: Date) {
    return this.sales.list({ sellerIds: [sellerId], since });
  }

  count(sellerId: string) {
    return this.sales.count({ sellerIds: [sellerId] });
  }

  /** getSalesForTeam: el super admin ve todas; el resto, las suyas y las de sus hijos. */
  async listForTeam(userId: string, role: string, since?: Date) {
    return this.sales.list({
      sellerIds: await this.teamScope(userId, role),
      since,
    });
  }

  async countForTeam(userId: string, role: string) {
    return this.sales.count({ sellerIds: await this.teamScope(userId, role) });
  }

  async update(id: string, changes: SaleChanges) {
    const sale = await this.sales.update(id, changes);
    if (!sale) throw new NotFoundException('Venta no encontrada');
    return sale;
  }

  /**
   * deleteSale: borra la venta y descuenta su comisión de la billetera de
   * `walletOwnerId` (el usuario que la borra, como en el original), sin bajar de 0.
   */
  async delete(id: string, walletOwnerId: string): Promise<true> {
    const sale = await this.sales.findById(id);
    if (!sale) throw new NotFoundException('Venta no encontrada');
    await this.sales.delete(id);
    if (sale.commission_earned > 0) {
      await this.profiles.decrementWalletFloorZero(
        walletOwnerId,
        sale.commission_earned,
      );
    }
    return true;
  }

  private async payDistributorOverride(parentId: string | null, price: number) {
    if (!parentId) return;
    const parent = await this.profiles.findById(parentId);
    if (!parent || parent.role !== ROLES.DISTRIBUTOR || !parent.is_certified)
      return;
    const { rate } = await this.metrics.calculate(parent);
    if (rate > 0) await this.profiles.incrementWallet(parent.id, price * rate);
  }

  private async teamScope(
    userId: string,
    role: string,
  ): Promise<string[] | undefined> {
    if (role === ROLES.SUPER_ADMIN) return undefined;
    return [userId, ...(await this.profiles.childIds(userId))];
  }
}
