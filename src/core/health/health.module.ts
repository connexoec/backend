import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { PingHealthIndicator } from './ping.health.js';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
  providers: [PingHealthIndicator],
})
export class HealthModule {}
