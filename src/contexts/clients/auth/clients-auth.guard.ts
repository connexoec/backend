import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../../core/auth/public.decorator.js';
import {
  type ClientsPrincipal,
  ClientsTokenService,
} from './clients-token.service.js';

const OPTIONAL_AUTH_KEY = 'clients:optionalAuth';

type AuthRequest = {
  headers: Record<string, string | undefined>;
  user?: ClientsPrincipal;
};

/**
 * Exige `Authorization: Bearer <access_token>` de clients. Con `@OptionalAuth()`
 * deja pasar a visitantes anónimos (antes, el rol `anon` de Supabase) y solo
 * identifica al usuario si manda token válido.
 */
@Injectable()
export class ClientsAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: ClientsTokenService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets))
      return true;
    const optional = this.reflector.getAllAndOverride<boolean>(
      OPTIONAL_AUTH_KEY,
      targets,
    );

    const request = context.switchToHttp().getRequest<AuthRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const principal =
      scheme === 'Bearer' && token ? await this.tokens.verify(token) : null;

    if (principal) request.user = principal;
    if (principal || optional) return true;
    throw new UnauthorizedException('Sesión inválida o expirada');
  }
}

/** Protege un controller de clients con su access token. */
export const ClientsAuth = () => applyDecorators(UseGuards(ClientsAuthGuard));

/** El handler acepta visitantes anónimos; `@CurrentUser()` queda undefined. */
export const OptionalAuth = () => SetMetadata(OPTIONAL_AUTH_KEY, true);
