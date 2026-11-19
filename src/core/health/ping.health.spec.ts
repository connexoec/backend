import { Test } from '@nestjs/testing';
import { HealthIndicatorService, TerminusModule } from '@nestjs/terminus';
import { PingHealthIndicator } from './ping.health.js';

describe('PingHealthIndicator', () => {
  let indicator: PingHealthIndicator;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [TerminusModule],
      providers: [PingHealthIndicator],
    }).compile();
    indicator = moduleRef.get(PingHealthIndicator);
    expect(moduleRef.get(HealthIndicatorService)).toBeDefined();
  });

  it('marca "up" cuando ping resuelve', async () => {
    const result = await indicator.check('db', {
      ping: () => Promise.resolve(),
    });
    expect(result.db.status).toBe('up');
  });

  it('marca "down" cuando ping falla', async () => {
    const result = await indicator.check('db', {
      ping: () => Promise.reject(new Error('x')),
    });
    expect(result.db.status).toBe('down');
  });

  it('marca "down" cuando ping excede el timeout', async () => {
    const slow = { ping: () => new Promise<void>((r) => setTimeout(r, 200)) };
    const result = await indicator.check('db', slow, 20);
    expect(result.db.status).toBe('down');
  });
});
