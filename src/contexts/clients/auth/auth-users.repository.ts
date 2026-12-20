import type {
  AuthUserRecord,
  AuthUserWithHash,
  NewAuthUser,
} from './auth-user.types.js';

export interface AuthUsersRepository {
  findById(id: string): Promise<AuthUserWithHash | null>;
  /** Correo comparado en minúsculas, como GoTrue. */
  findByEmail(email: string): Promise<AuthUserWithHash | null>;
  /**
   * Crea la cuenta y su perfil por defecto en una transacción
   * (antes: trigger on_auth_user_created → handle_new_user).
   */
  createWithDefaultProfile(user: NewAuthUser): Promise<AuthUserRecord>;
  updatePassword(id: string, encryptedPassword: string): Promise<void>;
  /** Cambia el correo ya confirmado (antes: auth.admin.updateUserById con email_confirm). */
  updateEmail(id: string, email: string): Promise<void>;
  confirmEmail(id: string): Promise<void>;
  touchLastSignIn(id: string): Promise<void>;
  /** Borra el perfil y la cuenta (antes: delete_user_complete). */
  deleteWithProfile(id: string): Promise<void>;
}

export const AUTH_USERS_REPOSITORY = Symbol('AUTH_USERS_REPOSITORY');
