export type PlatformRole = 'super_admin' | 'operator';

export interface AdminUserRecord {
  user_id: string;
  email: string | null;
  role: string;
  is_active: boolean;
  note: string | null;
  created_at: Date;
}

export interface AdminListItem extends AdminUserRecord {
  last_sign_in: Date | null;
}

/** Tabla admin_users: operadores y super admins de la plataforma. */
export interface AdminUsersRepository {
  findByUserId(userId: string): Promise<AdminUserRecord | null>;
  /** Super admins primero, luego por fecha de alta descendente. */
  listWithLastSignIn(): Promise<AdminListItem[]>;
  upsertOperator(data: {
    userId: string;
    email: string;
    note: string | null;
    createdBy: string;
  }): Promise<void>;
  delete(userId: string): Promise<void>;
  setActive(userId: string, isActive: boolean): Promise<void>;
}

export const ADMIN_USERS_REPOSITORY = Symbol('ADMIN_USERS_REPOSITORY');
