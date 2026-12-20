import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../core/config/env.schema.js';
import { RedisService } from '../../../core/redis/redis.service.js';

/** Tokens opacos de un solo uso guardados en Redis (solo su hash SHA-256). */
export interface OpaqueTokenStore {
  /** Emite un token nuevo asociado al usuario. */
  issue(userId: string): Promise<string>;
  /** Consume el token: devuelve el usuario y lo invalida. */
  consume(token: string): Promise<string | null>;
  revoke(token: string): Promise<void>;
}

export const REFRESH_TOKENS = Symbol('REFRESH_TOKENS');
export const RECOVERY_TOKENS = Symbol('RECOVERY_TOKENS');
export const SIGNUP_TOKENS = Symbol('SIGNUP_TOKENS');

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export class RedisOpaqueTokenStore implements OpaqueTokenStore {
  constructor(
    private readonly redis: RedisService,
    private readonly namespace: string,
    private readonly ttlSeconds: number,
  ) {}

  async issue(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.redis.client.set(this.key(token), userId, 'EX', this.ttlSeconds);
    return token;
  }

  async consume(token: string): Promise<string | null> {
    if (!token) return null;
    return this.redis.client.getdel(this.key(token));
  }

  async revoke(token: string): Promise<void> {
    if (token) await this.redis.client.del(this.key(token));
  }

  private key(token: string) {
    return `clients:auth:${this.namespace}:${hash(token)}`;
  }
}

/** Fábricas de los almacenes: refresh tokens (rotan en cada uso) y enlaces de correo. */
@Injectable()
export class SessionStoresFactory {
  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  refreshTokens(): OpaqueTokenStore {
    const days = this.config.get('CLIENTS_REFRESH_TOKEN_TTL_DAYS', {
      infer: true,
    });
    return new RedisOpaqueTokenStore(this.redis, 'refresh', days * 24 * 3600);
  }

  recoveryTokens(): OpaqueTokenStore {
    return new RedisOpaqueTokenStore(
      this.redis,
      'recovery',
      this.config.get('CLIENTS_RECOVERY_TTL', { infer: true }),
    );
  }

  signupTokens(): OpaqueTokenStore {
    return new RedisOpaqueTokenStore(
      this.redis,
      'signup',
      this.config.get('CLIENTS_SIGNUP_CONFIRM_TTL', { infer: true }),
    );
  }
}
