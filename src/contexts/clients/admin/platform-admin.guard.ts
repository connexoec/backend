import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClientsAuthGuard } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import {
  ADMIN_USERS_REPOSITORY,
  type AdminUsersRepository,
} from './admin-users.repository.js';

const REQUIRED_ROLE_KEY = 'clients:platformRole';
type Requirement = 'admin' | 'super_admin';

/** Mensajes de require_platform_admin / require_platform_super_admin. */
export const PlatformAdminMessages = {
  admin: 'No autorizado: se requiere una cuenta de administrador activa',
  super_admin: 'No autorizado: esta acción es exclusiva del Super Admin',
} as const;

/** Port de is_platform_admin / is_platform_super_admin. */
@Injectable()
export class PlatformAdminPolicy {
  constructor(
    @Inject(ADMIN_USERS_REPOSITORY)
    private readonly admins: AdminUsersRepository,
  ) {}

  async satisfies(userId: string, requirement: Requirement): Promise<boolean> {
    const admin = await this.admins.findByUserId(userId);
    if (!admin?.is_active) return false;
    return requirement === 'admin' || admin.role === 'super_admin';
  }
}

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(
    private readonly policy: PlatformAdminPolicy,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.getAllAndOverride<
      Requirement | undefined
    >(REQUIRED_ROLE_KEY, [context.getHandler(), context.getClass()]);
    if (!requirement) return true;
    const user = context
      .switchToHttp()
      .getRequest<{ user?: ClientsPrincipal }>().user;
    if (user && (await this.policy.satisfies(user.sub, requirement)))
      return true;
    throw new ForbiddenException(PlatformAdminMessages[requirement]);
  }
}

/** Requiere sesión y un administrador de plataforma activo. */
export const RequirePlatformAdmin = () =>
  applyDecorators(
    SetMetadata(REQUIRED_ROLE_KEY, 'admin'),
    UseGuards(ClientsAuthGuard, PlatformAdminGuard),
  );

/** Requiere sesión y el Super Admin de plataforma. */
export const RequirePlatformSuperAdmin = () =>
  applyDecorators(
    SetMetadata(REQUIRED_ROLE_KEY, 'super_admin'),
    UseGuards(ClientsAuthGuard, PlatformAdminGuard),
  );
