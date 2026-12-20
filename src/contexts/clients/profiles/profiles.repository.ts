import type { Profile } from '../../../generated/prisma-clients/client.js';

export type ProfileRow = Profile;
export type ProfileChanges = Partial<Omit<Profile, 'id'>>;

/** Columnas del listado del panel Super Admin. */
export type AdminProfileListItem = Pick<
  Profile,
  | 'id'
  | 'email'
  | 'username'
  | 'displayName'
  | 'plan'
  | 'theme'
  | 'location'
  | 'created_at'
  | 'is_active'
>;

export type ProfileSummary = Pick<
  Profile,
  'username' | 'displayName' | 'profilePhotoURL'
>;

/** Valor repetido en una columna única (p. ej. username). */
export class DuplicateProfileValueError extends Error {
  constructor(readonly constraint: string) {
    super(`duplicate key value violates unique constraint "${constraint}"`);
  }
}

export interface ProfilesRepository {
  findById(id: string): Promise<ProfileRow | null>;
  findByUsername(username: string): Promise<ProfileRow | null>;
  listByEmail(email: string): Promise<ProfileSummary[]>;
  listForAdmin(): Promise<AdminProfileListItem[]>;
  /** null si el perfil no existe. */
  update(id: string, changes: ProfileChanges): Promise<ProfileRow | null>;
  upsert(id: string, data: ProfileChanges): Promise<ProfileRow>;
}

export const CLIENT_PROFILES_REPOSITORY = Symbol('CLIENT_PROFILES_REPOSITORY');
