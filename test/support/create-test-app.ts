import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/bootstrap.js';

/**
 * Levanta la app completa con la misma configuración que producción.
 * `override` permite reemplazar adaptadores externos (p. ej. el envío de push).
 */
export async function createTestApp(
  override: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<INestApplication> {
  const moduleRef = await override(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();
  const app = await configureApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}
