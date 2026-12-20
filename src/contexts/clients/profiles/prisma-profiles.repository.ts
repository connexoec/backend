import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import {
  type AdminProfileListItem,
  DuplicateProfileValueError,
  type ProfileChanges,
  type ProfilesRepository,
} from './profiles.repository.js';

/** Nombre de constraint de Postgres para la columna única que chocó. */
function uniqueConstraint(error: Prisma.PrismaClientKnownRequestError): string {
  const target = (error.meta?.target ?? []) as string[] | string;
  const column = Array.isArray(target) ? target[0] : target;
  return `profiles_${column || 'username'}_key`;
}

function rethrow(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    throw new DuplicateProfileValueError(uniqueConstraint(error));
  }
  throw error;
}

@Injectable()
export class PrismaClientProfilesRepository implements ProfilesRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  findById(id: string) {
    return this.db.profile.findUnique({ where: { id } });
  }

  findByUsername(username: string) {
    return this.db.profile.findFirst({ where: { username } });
  }

  listByEmail(email: string) {
    return this.db.profile.findMany({
      where: { email },
      select: { username: true, displayName: true, profilePhotoURL: true },
    });
  }

  listForAdmin(): Promise<AdminProfileListItem[]> {
    return this.db.profile.findMany({
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        plan: true,
        theme: true,
        location: true,
        created_at: true,
        is_active: true,
      },
      orderBy: { created_at: 'desc' },
    });
  }

  async update(id: string, changes: ProfileChanges) {
    try {
      const rows = await this.db.profile.updateManyAndReturn({
        where: { id },
        data: changes as Prisma.ProfileUpdateManyMutationInput,
      });
      return rows[0] ?? null;
    } catch (error) {
      rethrow(error);
    }
  }

  async upsert(id: string, data: ProfileChanges) {
    try {
      return await this.db.profile.upsert({
        where: { id },
        create: { ...(data as Prisma.ProfileUncheckedCreateInput), id },
        update: data as Prisma.ProfileUncheckedUpdateInput,
      });
    } catch (error) {
      rethrow(error);
    }
  }
}
