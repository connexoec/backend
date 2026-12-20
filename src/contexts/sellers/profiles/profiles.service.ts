import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DuplicateEmailError } from '../shared/errors.js';
import {
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../shared/password-hasher.js';
import {
  DEFAULT_MEMBER_PASSWORD,
  GLOBAL_SEDE,
  ROLES,
  SEDE_ECUADOR,
  SEDE_VENEZUELA,
} from '../shared/sellers.constants.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import type { ProfileChanges, ProfileRecord } from './profile.types.js';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from './profiles.repository.js';

export interface NewTeamMemberInput {
  name?: string;
  email?: string;
  password?: string;
  role?: string;
  tier?: string | null;
  sede_asignada?: string | null;
}

export type ProfileUpdateInput = Omit<ProfileChanges, 'password_hash'> & {
  password?: string;
};

/** Casos de uso de perfiles y equipo (antes en dataService.js). */
@Injectable()
export class ProfilesService {
  constructor(
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** getProfile: 404 si no existe (el frontend cierra la sesión en ese caso). */
  async getProfile(id: string): Promise<ProfileRecord> {
    const profile = await this.profiles.findById(id);
    if (!profile) throw new NotFoundException('Perfil no encontrado');
    return profile;
  }

  listAll() {
    return this.profiles.listAll();
  }

  listCompliance() {
    return this.profiles.listCompliance();
  }

  listTeam(parentId: string) {
    return this.profiles.listChildren(parentId);
  }

  /** addTeamMember: correo normalizado, sede heredada del padre y clave temporal. */
  async addTeamMember(parentId: string | null, input: NewTeamMemberInput) {
    const email = (input.email ?? '').trim().toLowerCase();
    const sede = await this.resolveSede(parentId, email, input.sede_asignada);

    try {
      return await this.profiles.create({
        full_name: input.name,
        email,
        password_hash: await this.hasher.hash(
          input.password || DEFAULT_MEMBER_PASSWORD,
        ),
        role: input.role || ROLES.SELLER,
        tier: input.tier || null,
        tier_start_date: input.tier ? this.clock.now() : null,
        is_certified: false,
        wallet_balance: 0,
        parent_id: parentId,
        sede_asignada: sede,
      });
    } catch (error) {
      if (error instanceof DuplicateEmailError) {
        throw new ConflictException(
          `Ya existe una cuenta con el correo ${email}.`,
        );
      }
      throw error;
    }
  }

  /** updateProfile: correo normalizado; una clave nueva se guarda hasheada. */
  async update(id: string, input: ProfileUpdateInput): Promise<ProfileRecord> {
    const { password, ...rest } = input;
    const changes: ProfileChanges = { ...rest };
    if (typeof rest.email === 'string')
      changes.email = rest.email.trim().toLowerCase();
    if (typeof password === 'string')
      changes.password_hash = await this.hasher.hash(password);

    try {
      const updated = await this.profiles.update(id, changes);
      if (!updated) throw new NotFoundException('Perfil no encontrado');
      return updated;
    } catch (error) {
      if (error instanceof DuplicateEmailError) {
        throw new ConflictException(
          'Ese correo ya está registrado por otro usuario.',
        );
      }
      throw error;
    }
  }

  async certify(id: string): Promise<true> {
    await this.update(id, { is_certified: true });
    return true;
  }

  async deleteWithDependents(id: string): Promise<true> {
    await this.profiles.deleteWithDependents(id);
    return true;
  }

  async getBadges(id: string): Promise<unknown> {
    const profile = await this.profiles.findById(id);
    return profile?.badges ?? null;
  }

  async saveBadges(id: string, badges: unknown): Promise<void> {
    await this.profiles.update(id, { badges });
  }

  /**
   * 1) la sede pedida; 2) la del padre si no es GLOBAL ni 'null';
   * 3) por correo: si contiene "ve" → Venezuela, si no → Ecuador.
   */
  private async resolveSede(
    parentId: string | null,
    email: string,
    requested?: string | null,
  ): Promise<string> {
    if (requested) return requested;
    if (parentId) {
      const parent = await this.profiles.findById(parentId);
      const sede = parent?.sede_asignada;
      if (sede && sede !== GLOBAL_SEDE && sede !== 'null') return sede;
    }
    return email.includes('ve') ? SEDE_VENEZUELA : SEDE_ECUADOR;
  }
}
