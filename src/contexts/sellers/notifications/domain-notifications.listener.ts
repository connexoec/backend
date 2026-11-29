import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import type {
  InventoryRequestCreatedEvent,
  InventoryRequestStatusChangedEvent,
} from '../inventory/inventory.types.js';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import type { SaleCreatedEvent } from '../sales/sales.events.js';
import { SellersEvents } from '../shared/sellers.events.js';
import {
  isSaleNotifiable,
  saleNotification,
  stockRequestNotification,
  stockStatusNotification,
} from './notification-rules.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Avisos automáticos. Reemplaza a los triggers trg_notify_new_sale,
 * trg_notify_stock_request y trg_notify_stock_status. Igual que un trigger,
 * si fallan hacen fallar la operación que los disparó (`suppressErrors: false`).
 */
@Injectable()
export class DomainNotificationsListener {
  constructor(
    private readonly notifications: NotificationsService,
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  @OnEvent(SellersEvents.SaleCreated, { suppressErrors: false })
  async onSaleCreated({ sale }: SaleCreatedEvent): Promise<void> {
    if (!isSaleNotifiable(sale, this.clock.now()) || !sale.seller_id) return;
    const seller = await this.profiles.findById(sale.seller_id);
    if (!seller) return;

    const payload = saleNotification(sale, seller.full_name);
    // Al distribuidor padre (no a uno mismo si el padre es el propio vendedor).
    if (seller.parent_id && seller.parent_id !== sale.seller_id) {
      await this.notifications.notifyUser(seller.parent_id, payload);
    }
    // A los super admins (salvo que la venta sea suya).
    await this.notifications.notifySuperAdminsRaw(payload, sale.seller_id);
  }

  @OnEvent(SellersEvents.InventoryRequestCreated, { suppressErrors: false })
  async onInventoryRequestCreated({
    request,
  }: InventoryRequestCreatedEvent): Promise<void> {
    const distributor = request.distributor_id
      ? await this.profiles.findById(request.distributor_id)
      : null;
    await this.notifications.notifySuperAdminsRaw(
      stockRequestNotification(request, distributor?.full_name ?? null),
    );
  }

  @OnEvent(SellersEvents.InventoryRequestStatusChanged, {
    suppressErrors: false,
  })
  async onInventoryRequestStatusChanged({
    request,
    previousStatus,
  }: InventoryRequestStatusChangedEvent): Promise<void> {
    if (request.status === previousStatus) return;
    await this.notifications.notifyUser(
      request.distributor_id,
      stockStatusNotification(request),
    );
  }
}
