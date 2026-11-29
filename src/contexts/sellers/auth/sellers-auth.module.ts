import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../../../core/config/env.schema.js';
import { SellersAuthGuard } from './sellers-auth.guard.js';
import { SellersTokenService } from './sellers-token.service.js';

/** Infraestructura de tokens de sellers: firma, verificación y guard. */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('SELLERS_JWT_SECRET', { infer: true }),
        signOptions: {
          // Formato validado en env.schema (número + unidad, p. ej. 30d).
          expiresIn: config.get('SELLERS_JWT_EXPIRES_IN', {
            infer: true,
          }) as `${number}d`,
          audience: 'connexo-sellers',
        },
        verifyOptions: { audience: 'connexo-sellers' },
      }),
    }),
  ],
  providers: [SellersTokenService, SellersAuthGuard],
  exports: [SellersTokenService, SellersAuthGuard],
})
export class SellersAuthModule {}
