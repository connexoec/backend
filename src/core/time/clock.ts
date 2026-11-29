import { Injectable } from '@nestjs/common';

/** Fuente de la hora actual. Se inyecta para poder fijar el tiempo en los tests. */
export interface Clock {
  now(): Date;
}

export const CLOCK = Symbol('CLOCK');

@Injectable()
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}
