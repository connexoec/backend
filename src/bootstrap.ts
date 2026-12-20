import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import { MAX_UPLOAD_BYTES } from './contexts/clients/storage/storage.service.js';
import type { Env } from './core/config/env.schema.js';
import { JsonNumbersInterceptor } from './core/http/json-numbers.interceptor.js';
import { RedisIoAdapter } from './core/realtime/redis-io.adapter.js';

export const JSON_BODY_LIMIT = '20mb';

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
  // Subidas a Storage: el cuerpo es el archivo binario (cualquier Content-Type).
  const rawUpload = express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES });
  const uploadsOnly: RequestHandler = (req, res, next) =>
    req.method === 'PUT' ? rawUpload(req, res, next) : next();
  app.use('/clients/storage', uploadsOnly);
  // JSON hasta 20 MB: PostgREST y las Edge Functions aceptaban cuerpos grandes
  // (configuración en `profiles`, galerías, imágenes en base64 de extractCatalog).
  // Va después del parser binario de Storage, que ya marca el cuerpo como leído.
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.enableCors({ origin: origins, credentials: true });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalInterceptors(new JsonNumbersInterceptor());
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
