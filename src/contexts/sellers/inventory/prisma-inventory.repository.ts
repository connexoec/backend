import { Injectable } from '@nestjs/common';
import type {
  Inventory,
  InventoryRequest as InventoryRequestRow,
  Prisma,
} from '../../../generated/prisma-sellers/client.js';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import { toNumber } from '../shared/decimal.js';
import type {
  InventoryRepository,
  InventoryRequestsRepository,
} from './inventory.repository.js';
import type {
  InventoryChanges,
  InventoryItem,
  InventoryRequest,
  NewInventoryItem,
} from './inventory.types.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: string) => UUID.test(value);

const toItem = (row: Inventory): InventoryItem => ({
  ...row,
  price: toNumber(row.price),
});
const toRequest = (row: InventoryRequestRow): InventoryRequest => row;

@Injectable()
export class PrismaInventoryRepository implements InventoryRepository {
  constructor(private readonly db: SellersPrismaService) {}

  async list(sedeId?: string) {
    const rows = await this.db.inventory.findMany({
      where: sedeId ? { sede_id: sedeId } : undefined,
      orderBy: { name: 'asc' },
    });
    return rows.map(toItem);
  }

  async findById(id: string) {
    // Los pedidos guardan product_id en JSON: puede no ser un UUID (ids locales del frontend).
    if (!isUuid(id)) return null;
    const row = await this.db.inventory.findUnique({ where: { id } });
    return row ? toItem(row) : null;
  }

  async create(item: NewInventoryItem) {
    return toItem(await this.db.inventory.create({ data: item }));
  }

  async update(id: string, changes: InventoryChanges) {
    const rows = await this.db.inventory.updateManyAndReturn({
      where: { id },
      data: changes,
    });
    return rows[0] ? toItem(rows[0]) : null;
  }

  async delete(id: string) {
    await this.db.inventory.deleteMany({ where: { id } });
  }
}

@Injectable()
export class PrismaInventoryRequestsRepository implements InventoryRequestsRepository {
  constructor(private readonly db: SellersPrismaService) {}

  async create(data: {
    distributor_id: string;
    items: unknown;
    status: string;
    notes: string | null;
  }) {
    const row = await this.db.inventoryRequest.create({
      data: { ...data, items: data.items as Prisma.InputJsonValue },
    });
    return toRequest(row);
  }

  async findById(id: string) {
    const row = await this.db.inventoryRequest.findUnique({ where: { id } });
    return row ? toRequest(row) : null;
  }

  async list(distributorId?: string) {
    const rows = await this.db.inventoryRequest.findMany({
      where: distributorId ? { distributor_id: distributorId } : undefined,
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toRequest);
  }

  async updateStatus(id: string, status: string) {
    const rows = await this.db.inventoryRequest.updateManyAndReturn({
      where: { id },
      data: { status },
    });
    return rows[0] ? toRequest(rows[0]) : null;
  }

  async deleteAll() {
    await this.db.inventoryRequest.deleteMany();
  }
}
