import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Profile,
} from '../../../generated/prisma-sellers/client.js';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import { toNumber } from '../shared/decimal.js';
import { DuplicateEmailError } from '../shared/errors.js';
import type {
  NewProfile,
  ProfileChanges,
  ProfileCompliance,
  ProfileListItem,
  ProfileRecord,
  ProfileWithHash,
} from './profile.types.js';
import type { ProfilesRepository } from './profiles.repository.js';

const LIST_SELECT = {
  id: true,
  created_at: true,
  full_name: true,
  email: true,
  role: true,
  tier: true,
  tier_start_date: true,
  is_certified: true,
  wallet_balance: true,
  parent_id: true,
  sede_asignada: true,
  badges: true,
} satisfies Prisma.ProfileSelect;

function toRecord({ password_hash: _hash, ...row }: Profile): ProfileRecord {
  return { ...row, wallet_balance: toNumber(row.wallet_balance) };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

@Injectable()
export class PrismaProfilesRepository implements ProfilesRepository {
  constructor(private readonly db: SellersPrismaService) {}

  async findById(id: string) {
    const row = await this.db.profile.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async findByEmail(email: string) {
    const row = await this.db.profile.findUnique({ where: { email } });
    return row ? toRecord(row) : null;
  }

  async findLoginCandidates(
    normalizedEmail: string,
  ): Promise<ProfileWithHash[]> {
    const ids = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.profiles WHERE lower(btrim(email)) = ${normalizedEmail}`;
    if (ids.length === 0) return [];
    const rows = await this.db.profile.findMany({
      where: { id: { in: ids.map((r) => r.id) } },
    });
    return rows.map((row) => ({
      ...toRecord(row),
      password_hash: row.password_hash,
    }));
  }

  async listAll(): Promise<ProfileListItem[]> {
    const rows = await this.db.profile.findMany({
      select: LIST_SELECT,
      orderBy: { created_at: 'desc' },
    });
    return rows.map((r) => ({
      ...r,
      wallet_balance: toNumber(r.wallet_balance),
    }));
  }

  async listChildren(parentId: string): Promise<ProfileListItem[]> {
    const rows = await this.db.profile.findMany({
      select: LIST_SELECT,
      where: { parent_id: parentId },
      orderBy: { created_at: 'asc' },
    });
    return rows.map((r) => ({
      ...r,
      wallet_balance: toNumber(r.wallet_balance),
    }));
  }

  listCompliance(): Promise<ProfileCompliance[]> {
    return this.db.profile.findMany({
      select: {
        id: true,
        ruc: true,
        terms_accepted_at: true,
        terms_version: true,
      },
    });
  }

  async childIds(parentId: string) {
    const rows = await this.db.profile.findMany({
      select: { id: true },
      where: { parent_id: parentId },
    });
    return rows.map((r) => r.id);
  }

  async superAdminIds() {
    const rows = await this.db.profile.findMany({
      select: { id: true },
      where: { role: 'SUPER_ADMIN' },
    });
    return rows.map((r) => r.id);
  }

  async create(data: NewProfile) {
    try {
      return toRecord(await this.db.profile.create({ data }));
    } catch (error) {
      if (isUniqueViolation(error)) throw new DuplicateEmailError(data.email);
      throw error;
    }
  }

  async createMany(data: NewProfile[]) {
    const rows = await this.db.profile.createManyAndReturn({ data });
    return rows.map(toRecord);
  }

  async update(id: string, changes: ProfileChanges) {
    try {
      const row = await this.db.profile.update({
        where: { id },
        data: changes as Prisma.ProfileUncheckedUpdateInput,
      });
      return toRecord(row);
    } catch (error) {
      if (isUniqueViolation(error))
        throw new DuplicateEmailError(changes.email);
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        return null;
      }
      throw error;
    }
  }

  async incrementWallet(id: string, amount: number) {
    await this.db.profile.updateMany({
      where: { id },
      data: { wallet_balance: { increment: amount } },
    });
  }

  async decrementWalletFloorZero(id: string, amount: number) {
    const rows = await this.db.$queryRaw<{ wallet_balance: Prisma.Decimal }[]>`
      UPDATE public.profiles
      SET wallet_balance = GREATEST(0, wallet_balance - ${amount}::numeric)
      WHERE id = ${id}::uuid
      RETURNING wallet_balance`;
    return rows.length ? toNumber(rows[0].wallet_balance) : null;
  }

  async deleteWithDependents(id: string) {
    return this.db.$transaction(async (tx) => {
      const dependents = await tx.profile.findMany({
        select: { id: true },
        where: { parent_id: id },
      });
      const ids = [id, ...dependents.map((d) => d.id)];
      await tx.sale.deleteMany({ where: { seller_id: { in: ids } } });
      await tx.inventoryRequest.deleteMany({
        where: { distributor_id: { in: ids } },
      });
      await tx.profile.deleteMany({
        where: { id: { in: dependents.map((d) => d.id) } },
      });
      const { count } = await tx.profile.deleteMany({ where: { id } });
      return count > 0;
    });
  }

  async deleteAllExceptEmail(email: string) {
    // `neq` de PostgREST no incluía las filas con email NULL; `NOT (email = x)` tampoco.
    await this.db
      .$executeRaw`DELETE FROM public.profiles WHERE email <> ${email}`;
  }
}
