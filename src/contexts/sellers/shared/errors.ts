/** Errores de dominio: los servicios los traducen a respuestas HTTP. */
export class DuplicateEmailError extends Error {
  constructor(readonly email: string | null | undefined) {
    super(`Duplicate email: ${email ?? ''}`);
  }
}

export class InvalidColumnError extends Error {}
