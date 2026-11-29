import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import type { Env } from './core/config/env.schema.js';
import { RedisIoAdapter } from './core/realtime/redis-io.adapter.js';

/**
 * Configuración común a `main.ts` y a los tests e2e, para que los tests
 * ejerciten exactamente la misma app que corre en producción.
 */
export async function configureApp(
  app: INestApplication,
): Promise<INestApplication> {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const origins = config.get('CORS_ORIGINS', { infer: true });

  app.use(helmet());
  app.enableCors({ origin: origins, credentials: true });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();

  const ioAdapter = new RedisIoAdapter(
    app,
    config.get('REDIS_URL', { infer: true }),
    origins,
  );
  await ioAdapter.connect();
  app.useWebSocketAdapter(ioAdapter);

  return app;
}
