import type {
  NewProfile,
  ProfileCompliance,
  ProfileChanges,
  ProfileListItem,
  ProfileRecord,
  ProfileWithHash,
} from './profile.types.js';

export interface ProfilesRepository {
  findById(id: string): Promise<ProfileRecord | null>;
  findByEmail(email: string): Promise<ProfileRecord | null>;
  /** Cuentas cuyo correo, sin espacios ni mayúsculas, coincide (incluye el hash). */
  findLoginCandidates(normalizedEmail: string): Promise<ProfileWithHash[]>;
  listAll(): Promise<ProfileListItem[]>;
  listChildren(parentId: string): Promise<ProfileListItem[]>;
  listCompliance(): Promise<ProfileCompliance[]>;
  childIds(parentId: string): Promise<string[]>;
  superAdminIds(): Promise<string[]>;
  create(data: NewProfile): Promise<ProfileRecord>;
  createMany(data: NewProfile[]): Promise<ProfileRecord[]>;
  update(id: string, changes: ProfileChanges): Promise<ProfileRecord | null>;
  incrementWallet(id: string, amount: number): Promise<void>;
  /** wallet = max(0, wallet - amount); devuelve el saldo nuevo o null si no existe. */
  decrementWalletFloorZero(id: string, amount: number): Promise<number | null>;
  /** Borra el perfil, sus ventas, sus pedidos y los de sus dependientes directos. */
  deleteWithDependents(id: string): Promise<boolean>;
  deleteAllExceptEmail(email: string): Promise<void>;
}

export const PROFILES_REPOSITORY = Symbol('PROFILES_REPOSITORY');
