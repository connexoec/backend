import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Env } from '../../../core/config/env.schema.js';

/** Identidad autenticada de clients (claims del access token, como Supabase). */
export interface ClientsPrincipal {
  sub: string;
  email: string | null;
  role: 'authenticated';
}

@Injectable()
export class ClientsTokenService {
  readonly ttlSeconds: number;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService<Env, true>,
  ) {
    this.ttlSeconds = config.get('CLIENTS_ACCESS_TOKEN_TTL', { infer: true });
  }

  sign(userId: string, email: string | null): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, email, role: 'authenticated' },
      { expiresIn: this.ttlSeconds },
    );
  }

  async verify(token: string): Promise<ClientsPrincipal | null> {
    try {
      const { sub, email } =
        await this.jwt.verifyAsync<ClientsPrincipal>(token);
      return { sub, email, role: 'authenticated' };
    } catch {
      return null;
    }
  }
}
