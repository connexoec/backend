import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../../../core/config/env.schema.js';
import { AccountEmailsService } from './account-emails.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AUTH_USERS_REPOSITORY } from './auth-users.repository.js';
import { ClientsAuthGuard } from './clients-auth.guard.js';
import { ClientsTokenService } from './clients-token.service.js';
import {
  CLIENTS_PASSWORD_HASHER,
  ClientsBcryptHasher,
} from './password-hasher.js';
import { PrismaAuthUsersRepository } from './prisma-auth-users.repository.js';
import {
  RECOVERY_TOKENS,
  REFRESH_TOKENS,
  SessionStoresFactory,
  SIGNUP_TOKENS,
} from './session.store.js';

/**
 * Autenticación de clients (antes Supabase Auth). Exporta el guard, el
 * repositorio de cuentas y el hasher para los módulos de administración.
 */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('CLIENTS_JWT_SECRET', { infer: true }),
        signOptions: { audience: 'authenticated' },
        verifyOptions: { audience: 'authenticated' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    ClientsTokenService,
    ClientsAuthGuard,
    SessionStoresFactory,
    { provide: AUTH_USERS_REPOSITORY, useClass: PrismaAuthUsersRepository },
    { provide: CLIENTS_PASSWORD_HASHER, useClass: ClientsBcryptHasher },
    {
      provide: REFRESH_TOKENS,
      inject: [SessionStoresFactory],
      useFactory: (f: SessionStoresFactory) => f.refreshTokens(),
    },
    {
      provide: RECOVERY_TOKENS,
      inject: [SessionStoresFactory],
      useFactory: (f: SessionStoresFactory) => f.recoveryTokens(),
    },
    {
      provide: SIGNUP_TOKENS,
      inject: [SessionStoresFactory],
      useFactory: (f: SessionStoresFactory) => f.signupTokens(),
    },
    AccountEmailsService,
  ],
  exports: [
    ClientsTokenService,
    ClientsAuthGuard,
    AUTH_USERS_REPOSITORY,
    CLIENTS_PASSWORD_HASHER,
    AccountEmailsService,
  ],
})
export class ClientsAuthModule {}
