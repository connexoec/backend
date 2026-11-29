import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';

export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string | null | undefined): Promise<boolean>;
}

export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');

/**
 * bcrypt, compatible con los hashes `$2a$` que genera pgcrypto en la migración
 * 20261129000100_hash_passwords. Se hashea el valor sin espacios a los extremos
 * porque el login original comparaba `trim()` contra `trim()`.
 */
@Injectable()
export class BcryptPasswordHasher implements PasswordHasher {
  private static readonly ROUNDS = 10;

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain.trim(), BcryptPasswordHasher.ROUNDS);
  }

  async verify(
    plain: string,
    hash: string | null | undefined,
  ): Promise<boolean> {
    if (!hash) return false;
    return bcrypt.compare(plain.trim(), hash);
  }
}
