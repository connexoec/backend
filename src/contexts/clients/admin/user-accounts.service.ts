import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AUTH_USERS_REPOSITORY,
  type AuthUsersRepository,
} from '../auth/auth-users.repository.js';
import { AccountEmailsService } from '../auth/account-emails.service.js';
import { AuthMessages, MIN_PASSWORD_LENGTH } from '../auth/auth.service.js';
import {
  CLIENTS_PASSWORD_HASHER,
  type PasswordHasher,
} from '../auth/password-hasher.js';
import { presentUser } from '../auth/user.presenter.js';
import {
  ACCOUNT_PROFILES_REPOSITORY,
  type AccountProfileInput,
  type AccountProfilesRepository,
} from './account-profiles.repository.js';

export const AccountMessages = {
  emailTaken:
    'Este correo ya está registrado. Usa otro email o edita el perfil existente.',
  invalidEmail: 'Unable to validate email address: invalid format',
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Alta de cuentas desde el panel Super Admin. Reemplaza a supabase.auth.signUp
 * (más el trigger handle_new_user), create_user_profile y auto_confirm_user_email.
 */
@Injectable()
export class UserAccountsService {
  constructor(
    @Inject(AUTH_USERS_REPOSITORY) private readonly users: AuthUsersRepository,
    @Inject(ACCOUNT_PROFILES_REPOSITORY)
    private readonly profiles: AccountProfilesRepository,
    @Inject(CLIENTS_PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    private readonly emails: AccountEmailsService,
  ) {}

  /** Crea la cuenta (sin confirmar, como signUp), su perfil por defecto y envía la bienvenida. */
  async create(rawEmail: string, password: string) {
    const email = rawEmail.trim().toLowerCase();
    if (!EMAIL.test(email))
      throw new BadRequestException(AccountMessages.invalidEmail);
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new UnprocessableEntityException(AuthMessages.passwordTooShort);
    }
    if (await this.users.findByEmail(email))
      throw new ConflictException(AccountMessages.emailTaken);

    const user = await this.users.createWithDefaultProfile({
      email,
      encrypted_password: await this.hasher.hash(password),
    });
    // Correo "Confirm sign up" (bienvenida), como hacía signUp.
    await this.emails.sendSignupConfirmation({ id: user.id, email });
    return presentUser(user);
  }

  /** create_user_profile */
  upsertProfile(input: AccountProfileInput) {
    return this.profiles.upsertBasics(input);
  }

  /** auto_confirm_user_email */
  confirmEmail(userId: string) {
    return this.users.confirmEmail(userId);
  }
}
