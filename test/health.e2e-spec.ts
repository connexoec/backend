import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { RedisService } from '../src/core/redis/redis.service.js';
import { createTestApp } from './support/create-test-app.js';

describe('Health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health/live responde sin tocar dependencias', async () => {
    await request(app.getHttpServer())
      .get('/health/live')
      .expect(200, { status: 'ok' });
  });

  it('GET /health reporta las dos bases y Redis arriba', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);

    expect(res.body.status).toBe('ok');
    expect(Object.keys(res.body.info)).toEqual([
      'clients_db',
      'sellers_db',
      'redis',
    ]);
  });

  it('GET /health devuelve 503 si una dependencia cae', async () => {
    const redis = app.get(RedisService);
    const original = redis.ping.bind(redis);
    redis.ping = () => Promise.reject(new Error('redis caído'));

    try {
      const res = await request(app.getHttpServer()).get('/health').expect(503);
      expect(res.body.error.redis.status).toBe('down');
    } finally {
      redis.ping = original;
    }
  });

  it('aplica cabeceras de seguridad (helmet)', async () => {
    const res = await request(app.getHttpServer()).get('/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
