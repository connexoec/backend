import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  AUTH_USERS_REPOSITORY,
  type AuthUsersRepository,
} from '../auth/auth-users.repository.js';
import { MIN_PASSWORD_LENGTH } from '../auth/auth.service.js';
import {
  CLIENTS_PASSWORD_HASHER,
  type PasswordHasher,
} from '../auth/password-hasher.js';
import {
  ACCOUNT_PROFILES_REPOSITORY,
  type AccountProfilesRepository,
} from './account-profiles.repository.js';
import {
  ADMIN_USERS_REPOSITORY,
  type AdminUsersRepository,
} from './admin-users.repository.js';

/** Mensajes de las funciones SQL originales (el panel los muestra tal cual). */
export const PlatformAdminErrors = {
  userMissing: 'Ese usuario no existe en auth.users',
  alreadySuperAdmin: 'Ese usuario ya es Super Admin',
  removeSelf: 'No puedes quitarte el rol a ti mismo',
  removeSuperAdmin: 'No se puede quitar el rol al Super Admin desde aquí',
  deactivateSelf: 'No puedes desactivarte a ti mismo',
  modifySuperAdmin: 'No se puede modificar al Super Admin desde aquí',
  passwordTooShort: 'La contraseña debe tener al menos 6 caracteres',
  otherAdminPassword: 'No puedes cambiar la contraseña de otro administrador',
  deleteSelf: 'No puedes eliminar tu propia cuenta desde aquí',
  deleteAdmin:
    'Ese usuario es un administrador. Quítale el rol antes de eliminarlo.',
} as const;

/** Port de las funciones admin_* y get_my_admin_role / delete_user_complete. */
@Injectable()
export class PlatformAdminsService {
  constructor(
    @Inject(ADMIN_USERS_REPOSITORY)
    private readonly admins: AdminUsersRepository,
    @Inject(AUTH_USERS_REPOSITORY) private readonly users: AuthUsersRepository,
    @Inject(ACCOUNT_PROFILES_REPOSITORY)
    private readonly profiles: AccountProfilesRepository,
    @Inject(CLIENTS_PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {}

  /** get_my_admin_role */
  async myRole(userId: string) {
    const admin = await this.admins.findByUserId(userId);
    if (!admin) return { is_admin: false, role: null, is_active: false };
    return {
      is_admin: admin.is_active,
      role: admin.role,
      is_active: admin.is_active,
    };
  }

  /** admin_list_admins */
  async list() {
    return (await this.admins.listWithLastSignIn()).map((a) => ({
      user_id: a.user_id,
      email: a.email,
      role: a.role,
      is_active: a.is_active,
      note: a.note,
      created_at: a.created_at,
      last_sign_in: a.last_sign_in,
    }));
  }

  /** admin_register_operator */
  async registerOperator(
    actorId: string,
    userId: string,
    email: string,
    note: string | null,
  ) {
    if (!(await this.users.findById(userId)))
      throw new BadRequestException(PlatformAdminErrors.userMissing);
    if ((await this.admins.findByUserId(userId))?.role === 'super_admin') {
      throw new BadRequestException(PlatformAdminErrors.alreadySuperAdmin);
    }
    await this.admins.upsertOperator({
      userId,
      email: email.trim().toLowerCase(),
      note,
      createdBy: actorId,
    });
  }

  /** admin_remove_operator */
  async removeOperator(actorId: string, userId: string) {
    if (userId === actorId)
      throw new BadRequestException(PlatformAdminErrors.removeSelf);
    await this.assertNotSuperAdmin(
      userId,
      PlatformAdminErrors.removeSuperAdmin,
    );
    await this.admins.delete(userId);
  }

  /** admin_set_operator_active */
  async setOperatorActive(actorId: string, userId: string, isActive: boolean) {
    if (userId === actorId)
      throw new BadRequestException(PlatformAdminErrors.deactivateSelf);
    await this.assertNotSuperAdmin(
      userId,
      PlatformAdminErrors.modifySuperAdmin,
    );
    await this.admins.setActive(userId, isActive);
  }

  /** admin_set_user_password: no se puede cambiar la clave de otro administrador. */
  async setUserPassword(actorId: string, userId: string, password: string) {
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new BadRequestException(PlatformAdminErrors.passwordTooShort);
    }
    if (userId !== actorId && (await this.admins.findByUserId(userId))) {
      throw new BadRequestException(PlatformAdminErrors.otherAdminPassword);
    }
    if (await this.users.findById(userId)) {
      await this.users.updatePassword(userId, await this.hasher.hash(password));
    }
  }

  /** admin_delete_admin_profile: solo borra el perfil si el usuario es operador. */
  async deleteOperatorProfile(userId: string) {
    if ((await this.admins.findByUserId(userId))?.role !== 'operator') return;
    await this.profiles.deleteById(userId);
  }

  /** delete_user_complete */
  async deleteUser(actorId: string, userId: string) {
    if (userId === actorId)
      throw new BadRequestException(PlatformAdminErrors.deleteSelf);
    if (await this.admins.findByUserId(userId))
      throw new BadRequestException(PlatformAdminErrors.deleteAdmin);
    await this.users.deleteWithProfile(userId);
  }

  private async assertNotSuperAdmin(userId: string, message: string) {
    if ((await this.admins.findByUserId(userId))?.role === 'super_admin') {
      throw new BadRequestException(message);
    }
  }
}
