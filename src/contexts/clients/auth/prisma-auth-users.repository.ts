import { Injectable } from '@nestjs/common';
import type {
  AuthUser,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import type {
  AuthUserRecord,
  AuthUserWithHash,
  NewAuthUser,
} from './auth-user.types.js';
import type { AuthUsersRepository } from './auth-users.repository.js';
import { equalsIgnoreCase } from '../../../core/database/equals-ignore-case.js';

const SELECT = {
  id: true,
  email: true,
  encrypted_password: true,
  email_confirmed_at: true,
  last_sign_in_at: true,
  raw_app_meta_data: true,
  raw_user_meta_data: true,
  created_at: true,
  updated_at: true,
} satisfies Prisma.AuthUserSelect;

type Row = Pick<AuthUser, keyof typeof SELECT>;

const withHash = (row: Row): AuthUserWithHash => ({
  ...row,
  raw_app_meta_data: (row.raw_app_meta_data ?? {}) as Record<string, unknown>,
  raw_user_meta_data: (row.raw_user_meta_data ?? {}) as Record<string, unknown>,
});

const toRecord = (row: Row): AuthUserRecord => {
  const { encrypted_password: _hash, ...rest } = withHash(row);
  return rest;
};

/** Parte local del correo: el valor por defecto de username y displayName. */
const localPart = (email: string) => email.split('@')[0];

@Injectable()
export class PrismaAuthUsersRepository implements AuthUsersRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  async findById(id: string) {
    const row = await this.db.authUser.findUnique({
      where: { id },
      select: SELECT,
    });
    return row ? withHash(row) : null;
  }

  async findByEmail(email: string) {
    const row = await this.db.authUser.findFirst({
      where: { email: equalsIgnoreCase(email) },
      select: SELECT,
    });
    return row ? withHash(row) : null;
  }

  async createWithDefaultProfile(user: NewAuthUser) {
    const meta = user.user_metadata ?? {};
    const row = await this.db.$transaction(async (tx) => {
      const created = await tx.authUser.create({
        data: {
          email: user.email,
          encrypted_password: user.encrypted_password,
          email_confirmed_at: user.confirmed ? new Date() : null,
          raw_app_meta_data: { provider: 'email', providers: ['email'] },
          raw_user_meta_data: meta as Prisma.InputJsonValue,
        },
        select: SELECT,
      });
      // handle_new_user: perfil por defecto (ON CONFLICT (id) DO NOTHING).
      await tx.profile.createMany({
        data: {
          id: created.id,
          email: created.email,
          username:
            typeof meta.username === 'string'
              ? meta.username
              : localPart(user.email),
          displayName:
            typeof meta.displayName === 'string'
              ? meta.displayName
              : localPart(user.email),
          plan: 'free',
          theme: 'default',
          location: 'EC',
        },
        skipDuplicates: true,
      });
      return created;
    });
    return toRecord(row);
  }

  async updatePassword(id: string, encryptedPassword: string) {
    await this.db.authUser.update({
      where: { id },
      data: { encrypted_password: encryptedPassword, updated_at: new Date() },
    });
  }

  async updateEmail(id: string, email: string) {
    await this.db.authUser.update({
      where: { id },
      data: { email, email_confirmed_at: new Date(), updated_at: new Date() },
    });
  }

  async confirmEmail(id: string) {
    // COALESCE(email_confirmed_at, NOW()): no pisa una confirmación previa.
    await this.db.authUser.updateMany({
      where: { id, email_confirmed_at: null },
      data: { email_confirmed_at: new Date() },
    });
    await this.db.authUser.updateMany({
      where: { id },
      data: { updated_at: new Date() },
    });
  }

  async touchLastSignIn(id: string) {
    await this.db.authUser.update({
      where: { id },
      data: { last_sign_in_at: new Date() },
    });
  }

  async deleteWithProfile(id: string) {
    await this.db.$transaction([
      this.db.profile.deleteMany({ where: { id } }),
      this.db.authUser.deleteMany({ where: { id } }),
    ]);
  }
}
