import { envSchema } from './env.schema.js';

const valid = {
  CLIENTS_DATABASE_URL: 'postgresql://u:p@localhost:5432/clients',
  SELLERS_DATABASE_URL: 'postgres://u:p@localhost:5432/sellers',
  REDIS_URL: 'redis://localhost:6379',
  SELLERS_JWT_SECRET: 'x'.repeat(32),
  CLIENTS_JWT_SECRET: 'y'.repeat(32),
  STORAGE_ACCESS_KEY: 'key',
  STORAGE_SECRET_KEY: 'secret',
};

describe('envSchema', () => {
  it('aplica valores por defecto', () => {
    const env = envSchema.parse(valid);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.CORS_ORIGINS).toEqual([]);
  });

  it('convierte PORT y separa CORS_ORIGINS', () => {
    const env = envSchema.parse({
      ...valid,
      PORT: '8080',
      CORS_ORIGINS: 'https://a.com, https://b.com,',
    });
    expect(env.PORT).toBe(8080);
    expect(env.CORS_ORIGINS).toEqual(['https://a.com', 'https://b.com']);
  });

  it.each([
    'CLIENTS_DATABASE_URL',
    'SELLERS_DATABASE_URL',
    'REDIS_URL',
    'SELLERS_JWT_SECRET',
    'CLIENTS_JWT_SECRET',
  ] as const)('falla si falta %s', (key) => {
    const { [key]: _omit, ...rest } = valid;
    expect(envSchema.safeParse(rest).success).toBe(false);
  });

  it('rechaza URLs con protocolo equivocado', () => {
    expect(
      envSchema.safeParse({ ...valid, REDIS_URL: 'http://localhost' }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...valid, CLIENTS_DATABASE_URL: 'mysql://x' })
        .success,
    ).toBe(false);
  });

  it('rechaza un secreto JWT corto', () => {
    expect(
      envSchema.safeParse({ ...valid, SELLERS_JWT_SECRET: 'corto' }).success,
    ).toBe(false);
  });

  it('normaliza el correo del admin maestro y trata vacío como ausente', () => {
    const env = envSchema.parse({
      ...valid,
      SELLERS_MASTER_ADMIN_EMAIL: '  Admin@Connexo.EC ',
      SELLERS_MASTER_ADMIN_PASSWORD: '',
    });
    expect(env.SELLERS_MASTER_ADMIN_EMAIL).toBe('admin@connexo.ec');
    expect(env.SELLERS_MASTER_ADMIN_PASSWORD).toBeUndefined();
  });
});
