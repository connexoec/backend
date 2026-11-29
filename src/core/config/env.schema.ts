import { z } from 'zod';

/**
 * Contrato de variables de entorno. La app no arranca si falta una variable
 * obligatoria o tiene un formato inválido (falla rápido en el despliegue).
 * Cada fase agrega aquí solo las variables que su módulo necesita.
 */
/** Variable opcional: vacía cuenta como ausente. */
const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v : undefined));

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  CLIENTS_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  SELLERS_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),

  // ── sellers ────────────────────────────────────────────────────────
  /** Firma de los JWT de sellers. Mínimo 32 caracteres. */
  SELLERS_JWT_SECRET: z.string().min(32),
  /** Duración de la sesión (formato de `ms`: 30d, 12h…). */
  SELLERS_JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+(s|m|h|d|w|y)$/, 'Formato: número + unidad (s, m, h, d, w, y)')
    .default('30d'),
  /**
   * Super Admin maestro, configurado solo en el servidor. Opcionales: sin ellos
   * no hay admin maestro y su acceso falla de forma segura.
   */
  SELLERS_MASTER_ADMIN_EMAIL: optionalString.transform((v) =>
    v?.trim().toLowerCase(),
  ),
  SELLERS_MASTER_ADMIN_PASSWORD: optionalString,
  /** Llaves VAPID de Web Push (antes secretos de la Edge Function sendPush). */
  SELLERS_VAPID_PUBLIC_KEY: optionalString,
  SELLERS_VAPID_PRIVATE_KEY: optionalString,
  SELLERS_VAPID_SUBJECT: z.string().default('mailto:soporte@connexo.ec'),
});

export type Env = z.infer<typeof envSchema>;
