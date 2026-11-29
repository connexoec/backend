import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  GLOBAL_SEDE,
  SEDE_ECUADOR,
  SEDE_VENEZUELA,
} from '../shared/sellers.constants.js';
import { SellersEvents } from '../shared/sellers.events.js';
import {
  INVENTORY_REPOSITORY,
  INVENTORY_REQUESTS_REPOSITORY,
  type InventoryRepository,
  type InventoryRequestsRepository,
} from './inventory.repository.js';
import type {
  InventoryChanges,
  InventoryItem,
  InventoryRequest,
  InventoryRequestCreatedEvent,
  InventoryRequestItem,
  InventoryRequestStatusChangedEvent,
} from './inventory.types.js';

export type StockOperation = 'add' | 'set' | 'sub';

export interface NewItemInput {
  name: string;
  description?: string | null;
  category?: string | null;
  stock_quantity?: number | string | null;
  unit_type?: string | null;
  detail_packaging?: string | null;
  price?: number | string | null;
  sede_id?: string | null;
}

/** Contexto de sede de la UI → id de sede ("Venezuela" o cualquier otro = Ecuador). */
export function sedeIdForContext(context: string): string | undefined {
  if (context === GLOBAL_SEDE) return undefined;
  return context === 'Venezuela' ? SEDE_VENEZUELA : SEDE_ECUADOR;
}

/** Inventario y pedidos de stock (antes dataService.getInventory/…/updateRequestStatus). */
@Injectable()
export class InventoryService {
  constructor(
    @Inject(INVENTORY_REPOSITORY) private readonly items: InventoryRepository,
    @Inject(INVENTORY_REQUESTS_REPOSITORY)
    private readonly requests: InventoryRequestsRepository,
    private readonly events: EventEmitter2,
  ) {}

  list(sedeContext = GLOBAL_SEDE) {
    return this.items.list(sedeIdForContext(sedeContext));
  }

  add(input: NewItemInput) {
    return this.items.create({
      name: input.name,
      description: input.description || '',
      category: input.category || 'NFC',
      stock_quantity: Number(input.stock_quantity) || 0,
      unit_type: input.unit_type || 'UNIDAD',
      detail_packaging: input.detail_packaging || '',
      price: Number(input.price) || 0,
      sede_id: input.sede_id || SEDE_ECUADOR,
    });
  }

  async edit(id: string, changes: InventoryChanges): Promise<InventoryItem> {
    const item = await this.items.update(id, changes);
    if (!item) throw new NotFoundException('Producto no encontrado');
    return item;
  }

  async remove(id: string): Promise<true> {
    await this.items.delete(id);
    return true;
  }

  /** updateInventoryStock: 'add' suma, 'set' fija, 'sub' resta si alcanza. */
  async updateStock(
    id: string,
    quantity: number,
    type: StockOperation = 'add',
  ) {
    const item = await this.items.findById(id);
    if (!item) throw new NotFoundException('Producto no encontrado');

    let stock = item.stock_quantity;
    if (type === 'add') stock += quantity;
    if (type === 'set') stock = quantity;
    if (type === 'sub') {
      if (stock < quantity)
        throw new UnprocessableEntityException('Stock insuficiente');
      stock -= quantity;
    }
    return this.edit(id, { stock_quantity: stock });
  }

  async createRequest(
    distributorId: string,
    items: unknown,
    notes: string | null = '',
  ) {
    const request = await this.requests.create({
      distributor_id: distributorId,
      items,
      status: 'PENDING',
      notes,
    });
    await this.events.emitAsync(SellersEvents.InventoryRequestCreated, {
      request,
    } satisfies InventoryRequestCreatedEvent);
    return request;
  }

  listRequests(distributorId?: string) {
    return this.requests.list(distributorId);
  }

  /**
   * updateRequestStatus: cambia el estado y, si pasa a APPROVED por primera vez,
   * descuenta del almacén cada producto del pedido (mismo orden que el original:
   * primero el estado, después el stock).
   */
  async updateRequestStatus(
    id: string,
    status: string,
  ): Promise<InventoryRequest> {
    const previous = await this.requests.findById(id);
    const updated = await this.requests.updateStatus(id, status);
    if (!previous || !updated)
      throw new NotFoundException('Pedido no encontrado');

    await this.events.emitAsync(SellersEvents.InventoryRequestStatusChanged, {
      request: updated,
      previousStatus: previous.status,
    } satisfies InventoryRequestStatusChangedEvent);

    if (
      status === 'APPROVED' &&
      previous.status !== 'APPROVED' &&
      Array.isArray(previous.items)
    ) {
      for (const line of previous.items as InventoryRequestItem[]) {
        await this.updateStock(line.product_id, Number(line.quantity), 'sub');
      }
    }
    return updated;
  }
}
