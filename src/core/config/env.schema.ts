import { z } from 'zod';

/**
 * Contrato de variables de entorno. La app no arranca si falta una variable
 * obligatoria o tiene un formato inválido (falla rápido en el despliegue).
 * Cada fase agrega aquí solo las variables que su módulo necesita.
 */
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
});

export type Env = z.infer<typeof envSchema>;
