import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../core/config/env.schema.js';
import {
  MAIL_SENDER,
  type MailSender,
} from '../../../core/mail/mail-sender.js';
import {
  confirmSignupEmail,
  type RenderedEmail,
  resetPasswordEmail,
} from './email-templates.js';
import {
  type OpaqueTokenStore,
  RECOVERY_TOKENS,
  SIGNUP_TOKENS,
} from './session.store.js';

export type VerificationType = 'signup' | 'recovery';

/**
 * Correos de cuenta con enlace de un solo uso. El enlace abre la app con
 * `#<tipo>_token=…&type=<tipo>`; la app lo canjea en POST /clients/auth/verify
 * (igual que el {{ .ConfirmationURL }} de Supabase dejaba la sesión iniciada).
 */
@Injectable()
export class AccountEmailsService {
  private readonly logger = new Logger(AccountEmailsService.name);
  private readonly siteUrl: string;

  constructor(
    @Inject(MAIL_SENDER) private readonly mail: MailSender,
    @Inject(SIGNUP_TOKENS) private readonly signupTokens: OpaqueTokenStore,
    @Inject(RECOVERY_TOKENS) private readonly recoveryTokens: OpaqueTokenStore,
    config: ConfigService<Env, true>,
  ) {
    this.siteUrl = config.get('CLIENTS_SITE_URL', { infer: true });
  }

  /** "Confirm sign up". Mismo error que GoTrue si el correo no sale. */
  async sendSignupConfirmation(user: { id: string; email: string }) {
    const confirmationUrl = await this.link(
      'signup',
      await this.signupTokens.issue(user.id),
    );
    await this.deliver(
      user.email,
      confirmSignupEmail({
        email: user.email,
        confirmationUrl,
        siteUrl: this.siteUrl,
      }),
      'Error sending confirmation email',
    );
  }

  /** "Reset password". */
  async sendRecovery(user: { id: string; email: string }) {
    const confirmationUrl = await this.link(
      'recovery',
      await this.recoveryTokens.issue(user.id),
    );
    await this.deliver(
      user.email,
      resetPasswordEmail({ confirmationUrl }),
      'Error sending recovery email',
    );
  }

  /** Canjea el token del enlace: devuelve el usuario o null si es inválido o ya se usó. */
  consume(type: VerificationType, token: string): Promise<string | null> {
    return (
      type === 'signup' ? this.signupTokens : this.recoveryTokens
    ).consume(token);
  }

  private async link(type: VerificationType, token: string) {
    return `${this.siteUrl}/#${type}_token=${encodeURIComponent(token)}&type=${type}`;
  }

  private async deliver(to: string, email: RenderedEmail, failure: string) {
    try {
      await this.mail.send({ to, ...email });
    } catch (error) {
      this.logger.error(`${failure}: ${String(error)}`);
      throw new InternalServerErrorException(failure);
    }
  }
}
