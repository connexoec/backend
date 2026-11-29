/** Variables fijas para los tests (las URLs de infraestructura las pone global-setup). */
export const TEST_ENV = {
  NODE_ENV: 'test',
  TZ: 'America/Guayaquil',
  SELLERS_JWT_SECRET: 'test-secret-de-al-menos-32-caracteres!!',
  SELLERS_MASTER_ADMIN_EMAIL: 'master@connexo.ec',
  SELLERS_MASTER_ADMIN_PASSWORD: 'clave-maestra',
  SELLERS_VAPID_PUBLIC_KEY: 'test-public',
  SELLERS_VAPID_PRIVATE_KEY: 'test-private',
} as const;
