import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';

export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string | null | undefined): Promise<boolean>;
}

export const CLIENTS_PASSWORD_HASHER = Symbol('CLIENTS_PASSWORD_HASHER');

/**
 * bcrypt (cost 10), el mismo formato `$2a$` que guarda Supabase Auth en
 * auth.users.encrypted_password: las claves importadas siguen funcionando.
 * A diferencia de sellers, la clave se compara exacta (GoTrue no recorta).
 */
@Injectable()
export class ClientsBcryptHasher implements PasswordHasher {
  hash(plain: string) {
    return bcrypt.hash(plain, 10);
  }

  async verify(plain: string, hash: string | null | undefined) {
    return !!hash && bcrypt.compare(plain, hash);
  }
}
