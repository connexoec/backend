import type { Sede } from '../../../generated/prisma-sellers/client.js';

export interface NewSede {
  nombre_sede: string;
  pais: string | null;
  created_at: Date;
}

export interface SedesRepository {
  /** Ordenadas por nombre_sede ascendente. */
  list(): Promise<Sede[]>;
  create(data: NewSede): Promise<Sede>;
  delete(id: string): Promise<void>;
}

export const SEDES_REPOSITORY = Symbol('SEDES_REPOSITORY');
