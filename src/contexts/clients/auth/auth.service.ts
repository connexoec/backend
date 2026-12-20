import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthUserRecord, PublicUser, Session } from './auth-user.types.js';
import {
  AUTH_USERS_REPOSITORY,
  type AuthUsersRepository,
} from './auth-users.repository.js';
import { ClientsTokenService } from './clients-token.service.js';
import {
  CLIENTS_PASSWORD_HASHER,
  type PasswordHasher,
} from './password-hasher.js';
import {
  AccountEmailsService,
  type VerificationType,
} from './account-emails.service.js';
import { type OpaqueTokenStore, REFRESH_TOKENS } from './session.store.js';
import { presentUser } from './user.presenter.js';

/** Mensajes de Supabase Auth (GoTrue): el frontend los mostraba tal cual. */
export const AuthMessages = {
  invalidCredentials: 'Invalid login credentials',
  emailNotConfirmed: 'Email not confirmed',
  invalidRefreshToken: 'Invalid Refresh Token: Refresh Token Not Found',
  passwordTooShort: 'Password should be at least 6 characters.',
  samePassword: 'New password should be different from the old password.',
  invalidRecoveryLink: 'Email link is invalid or has expired',
} as const;

export const MIN_PASSWORD_LENGTH = 6;

/** Reemplazo de Supabase Auth para la app de clients. */
@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_USERS_REPOSITORY) private readonly users: AuthUsersRepository,
    @Inject(CLIENTS_PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(REFRESH_TOKENS) private readonly refreshTokens: OpaqueTokenStore,
    private readonly emails: AccountEmailsService,
    private readonly tokens: ClientsTokenService,
  ) {}

  /** supabase.auth.signInWithPassword */
  async signInWithPassword(email: string, password: string): Promise<Session> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());
    if (
      !user ||
      !(await this.hasher.verify(password, user.encrypted_password))
    ) {
      throw new BadRequestException(AuthMessages.invalidCredentials);
    }
    if (!user.email_confirmed_at)
      throw new BadRequestException(AuthMessages.emailNotConfirmed);

    await this.users.touchLastSignIn(user.id);
    return this.startSession({ ...user, last_sign_in_at: new Date() });
  }

  /** Renovación automática de la sesión (el refresh token rota en cada uso). */
  async refresh(refreshToken: string): Promise<Session> {
    const userId = await this.refreshTokens.consume(refreshToken);
    const user = userId ? await this.users.findById(userId) : null;
    if (!user) throw new BadRequestException(AuthMessages.invalidRefreshToken);
    return this.startSession(user);
  }

  /** supabase.auth.signOut */
  signOut(refreshToken: string | undefined) {
    return this.refreshTokens.revoke(refreshToken ?? '');
  }

  /** supabase.auth.getUser */
  async getUser(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Sesión inválida o expirada');
    return presentUser(user);
  }

  /** supabase.auth.updateUser({ password }) */
  async updatePassword(userId: string, password: string): Promise<PublicUser> {
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new UnprocessableEntityException(AuthMessages.passwordTooShort);
    }
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Sesión inválida o expirada');
    if (await this.hasher.verify(password, user.encrypted_password)) {
      throw new UnprocessableEntityException(AuthMessages.samePassword);
    }
    await this.users.updatePassword(userId, await this.hasher.hash(password));
    return this.getUser(userId);
  }

  /**
   * supabase.auth.resetPasswordForEmail. Responde igual exista o no el correo
   * (como GoTrue, para no revelar qué cuentas existen).
   */
  async sendRecovery(email: string): Promise<void> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());
    if (!user?.email) return;
    await this.emails.sendRecovery({ id: user.id, email: user.email });
  }

  /**
   * Canje de los enlaces de los correos (bienvenida o recuperación) por una
   * sesión, como el {{ .ConfirmationURL }} de Supabase. El de bienvenida además
   * confirma el correo.
   */
  async verify(type: VerificationType, token: string): Promise<Session> {
    const userId = await this.emails.consume(type, token);
    const user = userId ? await this.users.findById(userId) : null;
    if (!user)
      throw new UnauthorizedException(AuthMessages.invalidRecoveryLink);
    if (type === 'signup' && !user.email_confirmed_at) {
      await this.users.confirmEmail(user.id);
    }
    return this.startSession(user);
  }

  private async startSession(user: AuthUserRecord): Promise<Session> {
    const access = await this.tokens.sign(user.id, user.email);
    const refresh = await this.refreshTokens.issue(user.id);
    return {
      access_token: access,
      token_type: 'bearer',
      expires_in: this.tokens.ttlSeconds,
      expires_at: Math.floor(Date.now() / 1000) + this.tokens.ttlSeconds,
      refresh_token: refresh,
      user: presentUser(user),
    };
  }
}
