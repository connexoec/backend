/** Fila de `profiles` tal como la entregaba Supabase, sin la columna de contraseña. */
export interface ProfileRecord {
  id: string;
  created_at: Date;
  full_name: string | null;
  email: string | null;
  role: string;
  tier: string | null;
  tier_start_date: Date | null;
  is_certified: boolean;
  wallet_balance: number;
  parent_id: string | null;
  sede_asignada: string | null;
  badges: unknown;
  avatar_url: string | null;
  ruc: string | null;
  terms_accepted_at: Date | null;
  terms_version: string | null;
}

/**
 * Columnas de los listados (dataService.PROFILE_LIST_COLUMNS): sin avatar_url,
 * que puede pesar megabytes, y sin contraseña.
 */
export type ProfileListItem = Pick<
  ProfileRecord,
  | 'id'
  | 'created_at'
  | 'full_name'
  | 'email'
  | 'role'
  | 'tier'
  | 'tier_start_date'
  | 'is_certified'
  | 'wallet_balance'
  | 'parent_id'
  | 'sede_asignada'
  | 'badges'
>;

/** RUC y aceptación de términos de un perfil (dataService.getCompliance). */
export type ProfileCompliance = Pick<
  ProfileRecord,
  'id' | 'ruc' | 'terms_accepted_at' | 'terms_version'
>;

export interface ProfileWithHash extends ProfileRecord {
  password_hash: string | null;
}

export interface NewProfile {
  full_name?: string | null;
  email?: string | null;
  password_hash?: string | null;
  role?: string;
  tier?: string | null;
  tier_start_date?: Date | null;
  is_certified?: boolean;
  wallet_balance?: number;
  parent_id?: string | null;
  sede_asignada?: string | null;
}

export type ProfileChanges = Partial<
  Omit<ProfileRecord, 'id' | 'created_at'> & { password_hash: string | null }
>;
