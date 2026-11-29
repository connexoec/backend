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
import { TEST_ENV } from './test-env.js';

/**
 * Infra real para los tests e2e: un Postgres 17 (una base por contexto, como en
 * producción) y un Redis efímeros. A la base de sellers se le aplican las
 * migraciones Prisma reales, que replican el esquema volcado de Supabase.
 */
let postgres: StartedPostgreSqlContainer;
let redis: StartedRedisContainer;

export async function setup(): Promise<void> {
  [postgres, redis] = await Promise.all([
    new PostgreSqlContainer('postgres:17-alpine')
      .withDatabase('connexo_clients')
      .start(),
    new RedisContainer('redis:7-alpine').start(),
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
  });

  execFileSync(
    'npx',
    ['prisma', 'migrate', 'deploy', '--config', 'prisma.sellers.config.ts'],
    {
      env: process.env,
      stdio: 'pipe',
    },
  );
}

export async function teardown(): Promise<void> {
  await Promise.all([postgres?.stop(), redis?.stop()]);
}
