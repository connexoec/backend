import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../core/config/env.schema.js';

/** Super Admin maestro: sus credenciales solo viven en la configuración del servidor. */
@Injectable()
export class MasterAdminPolicy {
  private readonly email?: string;
  private readonly password?: string;

  constructor(config: ConfigService<Env, true>) {
    this.email = config.get('SELLERS_MASTER_ADMIN_EMAIL', { infer: true });
    this.password = config.get('SELLERS_MASTER_ADMIN_PASSWORD', {
      infer: true,
    });
  }

  get masterEmail(): string | undefined {
    return this.email;
  }

  isMaster(email: string | null | undefined): boolean {
    return !!this.email && (email ?? '').trim().toLowerCase() === this.email;
  }

  /** Mismo criterio que dataService.login: correo maestro + clave de entorno. */
  matchesCredentials(email: string, password: string): boolean {
    return (
      !!this.password && this.isMaster(email) && password === this.password
    );
  }
}
