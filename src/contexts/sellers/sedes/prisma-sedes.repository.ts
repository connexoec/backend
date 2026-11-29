import { Injectable } from '@nestjs/common';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import type { NewSede, SedesRepository } from './sedes.repository.js';

@Injectable()
export class PrismaSedesRepository implements SedesRepository {
  constructor(private readonly db: SellersPrismaService) {}

  list() {
    return this.db.sede.findMany({ orderBy: { nombre_sede: 'asc' } });
  }

  create(data: NewSede) {
    return this.db.sede.create({ data });
  }

  async delete(id: string) {
    await this.db.sede.deleteMany({ where: { id } });
  }
}
