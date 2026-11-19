import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import type { Pingable } from './pingable.js';

/** Indicador genérico: sirve para cualquier dependencia que implemente Pingable. */
@Injectable()
export class PingHealthIndicator {
  constructor(private readonly indicator: HealthIndicatorService) {}

  check(key: string, target: Pingable, timeoutMs = 1500) {
    return this.indicator
      .check(key)
      .attempt(() => target.ping())
      .withTimeout(timeoutMs);
  }
}
