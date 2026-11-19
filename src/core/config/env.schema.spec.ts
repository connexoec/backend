import { envSchema } from './env.schema.js';

const valid = {
  CLIENTS_DATABASE_URL: 'postgresql://u:p@localhost:5432/clients',
  SELLERS_DATABASE_URL: 'postgres://u:p@localhost:5432/sellers',
  REDIS_URL: 'redis://localhost:6379',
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
});
