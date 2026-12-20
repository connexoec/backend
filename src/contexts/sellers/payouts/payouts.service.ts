import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  type Payout,
} from '../../../generated/prisma-sellers/client.js';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import { toNumber } from '../shared/decimal.js';
import type { z } from 'zod';
import type {
  createPayoutSchema,
  updatePayoutSchema,
} from './payouts.schemas.js';

const toJson = (row: Payout) => ({ ...row, amount: toNumber(row.amount) });

/** Pagos a vendedores (antes dataService.getPayouts/createPayout/updatePayout/deletePayout). */
@Injectable()
export class PayoutsService {
  constructor(private readonly db: SellersPrismaService) {}

  /** Del más reciente al más antiguo. */
  async list(sellerId: string) {
    const rows = await this.db.payout.findMany({
      where: { seller_id: sellerId },
      orderBy: [{ period: 'desc' }, { created_at: 'desc' }],
    });
    return rows.map(toJson);
  }

  async create(data: z.infer<typeof createPayoutSchema>) {
    return toJson(await this.db.payout.create({ data }));
  }

  async update(id: string, data: z.infer<typeof updatePayoutSchema>) {
    try {
      return toJson(await this.db.payout.update({ where: { id }, data }));
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Pago no encontrado');
      }
      throw error;
    }
  }

  async remove(id: string): Promise<true> {
    await this.db.payout.deleteMany({ where: { id } });
    return true;
  }
}
