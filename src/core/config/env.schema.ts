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

  // ── correo (Resend, el mismo proveedor que usaban las Edge Functions) ──
  RESEND_API_KEY: optionalString,
  MAIL_FROM: z.string().default('Connexo <no-reply@connexo.ec>'),

  // ── almacenamiento de archivos (S3 compatible: MinIO, AWS S3, R2…) ──
  /** Endpoint S3. Vacío = AWS S3 estándar. Con MinIO: http://minio:9000 */
  STORAGE_ENDPOINT: optionalString,
  STORAGE_REGION: z.string().default('us-east-1'),
  STORAGE_ACCESS_KEY: z.string().min(1),
  STORAGE_SECRET_KEY: z.string().min(1),
  /** Prefijo de los buckets reales: `assets` → `<prefijo>assets`. */
  STORAGE_BUCKET_PREFIX: z.string().default('connexo-'),
  /** MinIO necesita rutas tipo path (http://host/bucket/clave). */
  STORAGE_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  // ── alertas de monitoreo (mismos nombres que en las Edge Functions) ──
  /** Errores del frontend de clients (antes Edge Function notifyError). */
  SLACK_WEBHOOK_URL: optionalString,
  DISCORD_WEBHOOK_URL: optionalString,
  ALERT_EMAIL_TO: optionalString,
  ALERT_EMAIL_FROM: z
    .string()
    .default('Connexo Alertas <onboarding@resend.dev>'),
  /** Acciones del panel Super Admin (antes Edge Function bright-service). */
  // Lectura de catálogos por foto (antes Edge Function extractCatalog).
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.string().default('gemini-3.6-flash'),
  // Puente KODA (antes Edge Functions kodaIntake y kodaWhatsApp).
  KODA_BRIDGE_SECRET: optionalString,
  KODA_INBOX_URL: z
    .url()
    .default(
      'https://keudcycnwjuneaclezjk.supabase.co/functions/v1/koda-wa-inbox',
    ),
  WHATSAPP_TOKEN: optionalString,
  WHATSAPP_PHONE_NUMBER_ID: optionalString,
  WHATSAPP_GRAPH_VERSION: z.string().default('v23.0'),
  KODA_WA_DAILY_LIMIT: z.coerce.number().default(50),
  KODA_WA_TEMPLATE: z.string().default('saludo_inicial_connexo'),
  KODA_WA_LANG: z.string().default('es_EC'),
  KODA_WA_BODY_PARAM_NAME: z.string().default(''),
  KODA_WA_HEADER_IMAGE_URL: optionalString,
  KODA_WA_SITE_URL: z.string().default('https://www.connexoapp.com'),
  KODA_WA_TPL_RECORDATORIO: z.string().default(''),
  KODA_WA_TPL_FIN: z.string().default(''),
  KODA_WA_PURGA: z.string().default(''),
  SLACK_ADMIN_WEBHOOK_URL: optionalString,
  DISCORD_ADMIN_WEBHOOK_URL: optionalString,
  ADMIN_ALERT_EMAIL_TO: optionalString,
  ADMIN_ALERT_EMAIL_FROM: z
    .string()
    .default('Connexo Panel <onboarding@resend.dev>'),

  // ── clients ────────────────────────────────────────────────────────
  /** Firma de los access tokens de clients (reemplaza al JWT de Supabase Auth). */
  CLIENTS_JWT_SECRET: z.string().min(32),
  /** Vida del access token en segundos (Supabase usaba 3600). */
  CLIENTS_ACCESS_TOKEN_TTL: z.coerce.number().int().min(60).default(3600),
  /** Vida del refresh token en días. */
  CLIENTS_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(90),
  /** Vida del enlace de recuperación de clave en segundos. */
  CLIENTS_RECOVERY_TTL: z.coerce.number().int().min(60).default(3600),
  /** Vida del enlace del correo de bienvenida en segundos (Supabase: 24 h). */
  CLIENTS_SIGNUP_CONFIRM_TTL: z.coerce.number().int().min(60).default(86400),
  /** URL de la app de clients (destino de los enlaces de los correos). */
  CLIENTS_SITE_URL: z.url().default('http://localhost:5173'),

  /** Llaves VAPID de Web Push de clients (antes, secretos de su Edge Function sendPush). */
  CLIENTS_VAPID_PUBLIC_KEY: optionalString,
  CLIENTS_VAPID_PRIVATE_KEY: optionalString,
  CLIENTS_VAPID_SUBJECT: z.string().default('mailto:soporte@connexo.ec'),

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
