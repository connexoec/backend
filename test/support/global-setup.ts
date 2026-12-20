import { execFileSync } from 'node:child_process';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import {
  RedisContainer,
  type StartedRedisContainer,
} from '@testcontainers/redis';
import { Client } from 'pg';
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from 'testcontainers';
import { TEST_ENV } from './test-env.js';

/**
 * Infra real para los tests e2e: un Postgres 17 (una base por contexto, como en
 * producción), un Redis y un S3 compatible (RustFS) efímeros. A cada base se le aplican sus
 * migraciones Prisma reales, que replican el esquema volcado de Supabase.
 */
let postgres: StartedPostgreSqlContainer;
let redis: StartedRedisContainer;
let s3: StartedTestContainer;

/** S3 compatible para los tests (MinIO ya no publica imágenes Docker). */
const S3_IMAGE =
  'rustfs/rustfs@sha256:69bd3c4d8d79b74723bfd68c9fbd9085155d4d4b44a5a136d87502f3075cc68c';
const S3_CREDENTIALS = {
  key: 'test-access-key',
  secret: 'test-secret-key-123',
};

export async function setup(): Promise<void> {
  [postgres, redis, s3] = await Promise.all([
    new PostgreSqlContainer('postgres:17-alpine')
      .withDatabase('connexo_clients')
      .start(),
    new RedisContainer('redis:7-alpine').start(),
    new GenericContainer(S3_IMAGE)
      .withEnvironment({
        RUSTFS_ACCESS_KEY: S3_CREDENTIALS.key,
        RUSTFS_SECRET_KEY: S3_CREDENTIALS.secret,
      })
      .withExposedPorts(9000)
      .withWaitStrategy(Wait.forListeningPorts())
      .start(),
  ]);

  const admin = new Client({ connectionString: postgres.getConnectionUri() });
  await admin.connect();
  await admin.query('CREATE DATABASE connexo_sellers');
  await admin.end();

  const sellersUrl = new URL(postgres.getConnectionUri());
  sellersUrl.pathname = '/connexo_sellers';

  Object.assign(process.env, TEST_ENV, {
    CLIENTS_DATABASE_URL: postgres.getConnectionUri(),
    SELLERS_DATABASE_URL: sellersUrl.toString(),
    REDIS_URL: redis.getConnectionUrl(),
    STORAGE_ENDPOINT: `http://${s3.getHost()}:${s3.getMappedPort(9000)}`,
    STORAGE_ACCESS_KEY: S3_CREDENTIALS.key,
    STORAGE_SECRET_KEY: S3_CREDENTIALS.secret,
  });

  for (const context of ['clients', 'sellers']) {
    execFileSync(
      'npx',
      [
        'prisma',
        'migrate',
        'deploy',
        '--config',
        `prisma.${context}.config.ts`,
      ],
      {
        env: process.env,
        stdio: 'pipe',
      },
    );
  }
}

export async function teardown(): Promise<void> {
  await Promise.all([postgres?.stop(), redis?.stop(), s3?.stop()]);
}
