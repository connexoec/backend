import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { ClientsPrismaService } from '../database/clients-prisma.service.js';
import { SellersPrismaService } from '../database/sellers-prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { PingHealthIndicator } from './ping.health.js';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly ping: PingHealthIndicator,
    private readonly clientsDb: ClientsPrismaService,
    private readonly sellersDb: SellersPrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Liveness: el proceso responde. */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Readiness: todas las dependencias responden. */
  @Get()
  @HealthCheck()
  ready() {
    return this.health.check([
      () => this.ping.check('clients_db', this.clientsDb),
      () => this.ping.check('sellers_db', this.sellersDb),
      () => this.ping.check('redis', this.redis),
    ]);
  }
}
