import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type {
  InventoryRepository,
  InventoryRequestsRepository,
} from './inventory.repository.js';
import { InventoryService, sedeIdForContext } from './inventory.service.js';
import type { InventoryItem, InventoryRequest } from './inventory.types.js';

class FakeItems implements InventoryRepository {
  rows: InventoryItem[] = [];
  async list(sedeId?: string) {
    return this.rows.filter((r) => !sedeId || r.sede_id === sedeId);
  }
  async findById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async create(item: Omit<InventoryItem, 'id' | 'created_at'>) {
    const row = {
      id: `i${this.rows.length + 1}`,
      created_at: new Date(),
      ...item,
    };
    this.rows.push(row);
    return row;
  }
  async update(id: string, changes: Partial<InventoryItem>) {
    const row = this.rows.find((r) => r.id === id);
    return row ? Object.assign(row, changes) : null;
  }
  async delete(id: string) {
    this.rows = this.rows.filter((r) => r.id !== id);
  }
}

class FakeRequests implements InventoryRequestsRepository {
  rows: InventoryRequest[] = [];
  async create(data: Omit<InventoryRequest, 'id' | 'created_at'>) {
    const row = {
      id: `r${this.rows.length + 1}`,
      created_at: new Date(),
      ...data,
    };
    this.rows.push(row);
    return row;
  }
  async findById(id: string) {
    const row = this.rows.find((r) => r.id === id);
    return row ? { ...row } : null;
  }
  async list() {
    return this.rows;
  }
  async updateStatus(id: string, status: string) {
    const row = this.rows.find((r) => r.id === id);
    return row ? Object.assign(row, { status }) : null;
  }
  async deleteAll() {
    this.rows = [];
  }
}

/** Paridad con dataService (inventario y pedidos de stock). */
describe('InventoryService', () => {
  let items: FakeItems;
  let requests: FakeRequests;
  let events: { emitAsync: ReturnType<typeof vi.fn> };
  let service: InventoryService;

  beforeEach(async () => {
    items = new FakeItems();
    requests = new FakeRequests();
    events = { emitAsync: vi.fn(async () => []) };
    service = new InventoryService(
      items,
      requests,
      events as unknown as EventEmitter2,
    );
    await service.add({ name: 'Tarjeta', stock_quantity: '10', price: '0.45' });
  });

  it('contexto de sede → id de sede', () => {
    expect(sedeIdForContext('GLOBAL')).toBeUndefined();
    expect(sedeIdForContext('Venezuela')).toBe('sede-ve-1');
    expect(sedeIdForContext('Ecuador')).toBe('sede-ec-1');
  });

  it('add aplica los valores por defecto del original', () => {
    expect(items.rows[0]).toMatchObject({
      description: '',
      category: 'NFC',
      stock_quantity: 10,
      unit_type: 'UNIDAD',
      detail_packaging: '',
      price: 0.45,
      sede_id: 'sede-ec-1',
    });
  });

  it('updateStock add / set / sub', async () => {
    expect((await service.updateStock('i1', 5, 'add')).stock_quantity).toBe(15);
    expect((await service.updateStock('i1', 3, 'set')).stock_quantity).toBe(3);
    expect((await service.updateStock('i1', 2, 'sub')).stock_quantity).toBe(1);
  });

  it('updateStock: stock insuficiente y producto inexistente', async () => {
    await expect(service.updateStock('i1', 11, 'sub')).rejects.toThrow(
      new UnprocessableEntityException('Stock insuficiente'),
    );
    await expect(service.updateStock('x', 1)).rejects.toThrow(
      new NotFoundException('Producto no encontrado'),
    );
  });

  it('aprobar un pedido descuenta el stock una sola vez', async () => {
    const req = await service.createRequest(
      'd1',
      [{ product_id: 'i1', quantity: '4' }],
      'n',
    );
    expect(req.status).toBe('PENDING');

    await service.updateRequestStatus(req.id, 'APPROVED');
    await service.updateRequestStatus(req.id, 'APPROVED');

    expect(items.rows[0].stock_quantity).toBe(6);
    expect(events.emitAsync).toHaveBeenCalledWith(
      'sellers.inventory-request.status-changed',
      {
        request: expect.objectContaining({ status: 'APPROVED' }),
        previousStatus: 'PENDING',
      },
    );
  });

  it('rechazar no toca el stock', async () => {
    const req = await service.createRequest('d1', [
      { product_id: 'i1', quantity: 4 },
    ]);
    await service.updateRequestStatus(req.id, 'REJECTED');
    expect(items.rows[0].stock_quantity).toBe(10);
  });
});
