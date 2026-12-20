import { Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { GastroInventoryItems, GastroPurchases } from './gastro.tables.js';

/** receive_gastro_purchase: marca la compra recibida y suma el stock (solo el dueño). */
@Injectable()
export class GastroPurchasesService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly purchases: GastroPurchases,
    private readonly inventory: GastroInventoryItems,
  ) {}

  async receive(ownerId: string, purchaseId: string) {
    const purchase = await this.purchases.findOwned(ownerId, purchaseId);
    if (!purchase) return { ok: false, error: 'no encontrada' };
    if (purchase.status === 'recibido') return { ok: true, already: true };

    const received = await this.db.gastroPurchase.update({
      where: { id: purchaseId },
      data: { status: 'recibido', received_at: new Date() },
    });
    await this.purchases.emit('UPDATE', received);

    if (purchase.item_id && purchase.qty.toNumber() > 0) {
      const items = await this.db.gastroInventory.updateManyAndReturn({
        where: { id: purchase.item_id, restaurant_id: ownerId },
        data: {
          stock_qty: { increment: purchase.qty },
          supplier_status: 'recibido',
          updated_at: new Date(),
        },
      });
      for (const item of items) await this.inventory.emit('UPDATE', item);
    }
    return { ok: true };
  }
}
