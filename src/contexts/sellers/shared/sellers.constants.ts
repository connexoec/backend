/**
 * Reglas de negocio copiadas tal cual de sellers/src/services/dataService.js.
 * No se cambian valores: la migración debe dar exactamente los mismos números.
 */
export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  DISTRIBUTOR: 'DISTRIBUTOR',
  SELLER: 'SELLER',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export interface Tier {
  id: string;
  label: string;
  rate: number;
  base: number;
}

export const TIERS: { SELLER: Tier[]; DISTRIBUTOR: Tier[] } = {
  SELLER: [
    { id: 'PRO', label: 'VENDEDOR PRO', rate: 0.07, base: 250 },
    { id: 'ULTRA', label: 'VENDEDOR ULTRA', rate: 0.09, base: 350 },
  ],
  DISTRIBUTOR: [
    { id: 'D1', label: 'DISTRIBUIDOR 1', rate: 0.12, base: 500 },
    { id: 'D2', label: 'DISTRIBUIDOR 2', rate: 0.15, base: 700 },
    { id: 'D3', label: 'DISTRIBUIDOR 3', rate: 0.18, base: 850 },
  ],
};

/** Clave temporal de las cuentas nuevas (el mensaje de login la menciona). */
export const DEFAULT_MEMBER_PASSWORD = 'connexo123';

/** sellers/src/constants/customerProfiles.js → DEFAULT_PROFILE_TYPE */
export const DEFAULT_PROFILE_TYPE = 'ESTANDAR';

export const SEDE_ECUADOR = 'sede-ec-1';
export const SEDE_VENEZUELA = 'sede-ve-1';

/** Contexto de sede que significa "todas". */
export const GLOBAL_SEDE = 'GLOBAL';
