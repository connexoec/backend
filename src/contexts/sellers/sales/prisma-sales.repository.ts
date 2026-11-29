import { Injectable } from '@nestjs/common';
import { Prisma, type Sale } from '../../../generated/prisma-sellers/client.js';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import { toNumber } from '../shared/decimal.js';
import type {
  NewSale,
  SaleChanges,
  SaleFilter,
  SaleRecord,
} from './sale.types.js';
import type { SalesRepository } from './sales.repository.js';

function toRecord(row: Sale): SaleRecord {
  return {
    ...row,
    amount: toNumber(row.amount),
    commission_earned: toNumber(row.commission_earned),
  };
}

function toWhere({
  sellerIds,
  since,
  planTypeContains,
}: SaleFilter): Prisma.SaleWhereInput {
  return {
    ...(sellerIds && { seller_id: { in: sellerIds } }),
    ...(since && { created_at: { gte: since } }),
    ...(planTypeContains && {
      plan_type: { contains: planTypeContains, mode: 'insensitive' as const },
    }),
  };
}

@Injectable()
export class PrismaSalesRepository implements SalesRepository {
  constructor(private readonly db: SellersPrismaService) {}

  async create(sale: NewSale) {
    return toRecord(await this.db.sale.create({ data: sale }));
  }

  async createMany(sales: NewSale[]) {
    await this.db.sale.createMany({ data: sales });
  }

  async findById(id: string) {
    const row = await this.db.sale.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async list(filter: SaleFilter) {
    const rows = await this.db.sale.findMany({
      where: toWhere(filter),
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toRecord);
  }

  count(filter: SaleFilter) {
    return this.db.sale.count({ where: toWhere(filter) });
  }

  async update(id: string, changes: SaleChanges) {
    const result = await this.db.sale.updateManyAndReturn({
      where: { id },
      data: changes,
    });
    return result[0] ? toRecord(result[0]) : null;
  }

  async delete(id: string) {
    await this.db.sale.deleteMany({ where: { id } });
  }

  async deleteAll() {
    await this.db.sale.deleteMany();
  }
}
