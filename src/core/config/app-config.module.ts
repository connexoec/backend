import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { z } from 'zod';
import { envSchema } from './env.schema.js';
import { resolveFileSecrets } from './file-secrets.js';

/** Valida el entorno; los secretos pueden llegar como archivos (`VAR_FILE`). */
export function validateEnv(config: Record<string, unknown>) {
  const result = envSchema.safeParse(resolveFileSecrets(config));
  if (!result.success) {
    throw new Error(
      `Configuración inválida:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
    }),
  ],
})
export class AppConfigModule {}
