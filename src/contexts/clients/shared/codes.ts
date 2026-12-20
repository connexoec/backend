import { createHash, randomInt, randomUUID } from 'node:crypto';

/** Alfabeto de los códigos de pedido/reserva de gastro (0-9 y A-Z). */
export const ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Alfabeto sin caracteres ambiguos (sin I, O, Q, 0, 1) de varias verticales. */
export const UNAMBIGUOUS = 'ABCDEFGHJKLMNPRSTUVWXYZ23456789';

/** Código aleatorio de `length` caracteres del alfabeto. */
export function randomCode(alphabet: string, length: number): string {
  let code = '';
  for (let i = 0; i < length; i++) code += alphabet[randomInt(alphabet.length)];
  return code;
}

/** `upper(substr(md5(gen_random_uuid()::text), 1, 6))`: código de socio del club. */
export function md5MemberCode(): string {
  return createHash('md5')
    .update(randomUUID())
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
}

/** NULLIF(btrim(x), '') */
export function blankToNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

/** regexp_replace(x, '\D', '', 'g'): solo dígitos. */
export function digitsOnly(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

/**
 * `prefix` + `length` caracteres de {@link UNAMBIGUOUS} que aún no existan
 * (port de `_gym_new_code` / `_stage_new_code` y similares).
 */
export async function uniqueCode(
  exists: (code: string) => Promise<boolean>,
  length: number,
  prefix = '',
): Promise<string> {
  for (;;) {
    const code = prefix + randomCode(UNAMBIGUOUS, length);
    if (!(await exists(code))) return code;
  }
}
