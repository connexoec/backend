import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import {
  RedisContainer,
  type StartedRedisContainer,
} from '@testcontainers/redis';
import { Client } from 'pg';

/**
 * Infra real para los tests e2e: un Postgres (con una base por contexto, como en
 * producción) y un Redis efímeros. Se levantan una vez por corrida.
 * Cuando exista el baseline (db/baseline/*), aquí se restaurará antes de los tests.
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

  process.env.NODE_ENV = 'test';
  process.env.CLIENTS_DATABASE_URL = postgres.getConnectionUri();
  process.env.SELLERS_DATABASE_URL = sellersUrl.toString();
  process.env.REDIS_URL = redis.getConnectionUrl();
}

export async function teardown(): Promise<void> {
  await Promise.all([postgres?.stop(), redis?.stop()]);
}
