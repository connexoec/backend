import { Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

export interface AccountProfileInput {
  userId: string;
  email: string;
  username: string;
  displayName: string;
  plan: string;
  theme: string;
  location: string;
}

/** Datos básicos del perfil que administra el panel Super Admin. */
export interface AccountProfilesRepository {
  /** create_user_profile: INSERT … ON CONFLICT (id) DO UPDATE de los datos básicos. */
  upsertBasics(input: AccountProfileInput): Promise<void>;
  deleteById(userId: string): Promise<void>;
}

export const ACCOUNT_PROFILES_REPOSITORY = Symbol(
  'ACCOUNT_PROFILES_REPOSITORY',
);

@Injectable()
export class PrismaAccountProfilesRepository implements AccountProfilesRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  async upsertBasics({ userId, ...basics }: AccountProfileInput) {
    await this.db.profile.upsert({
      where: { id: userId },
      create: { id: userId, ...basics },
      update: basics,
    });
  }

  async deleteById(userId: string) {
    await this.db.profile.deleteMany({ where: { id: userId } });
  }
}
