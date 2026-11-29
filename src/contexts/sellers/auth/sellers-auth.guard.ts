import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../../core/auth/public.decorator.js';
import type { SellersPrincipal } from './sellers-principal.js';
import { SellersTokenService } from './sellers-token.service.js';

/** Exige `Authorization: Bearer <jwt>` emitido por el login de sellers. */
@Injectable()
export class SellersAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: SellersTokenService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: SellersPrincipal;
    }>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const principal =
      scheme === 'Bearer' && token ? await this.tokens.verify(token) : null;
    if (!principal)
      throw new UnauthorizedException('Sesión inválida o expirada');

    request.user = principal;
    return true;
  }
}
