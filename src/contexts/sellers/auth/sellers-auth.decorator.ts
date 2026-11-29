import { applyDecorators, UseGuards } from '@nestjs/common';
import { SellersAuthGuard } from './sellers-auth.guard.js';

/** Protege un controller de sellers con su JWT. */
export const SellersAuth = () => applyDecorators(UseGuards(SellersAuthGuard));
