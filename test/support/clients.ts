import type { TestingModuleBuilder } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ClientsPrismaService } from '../../src/core/database/clients-prisma.service.js';
import {
  MAIL_SENDER,
  type MailMessage,
  type MailSender,
} from '../../src/core/mail/mail-sender.js';
import { CLIENTS_PUSH_SENDER } from '../../src/contexts/clients/notifications/push-delivery.service.js';
import type {
  PushSender,
  PushTarget,
} from '../../src/core/push/web-push.sender.js';
import { createTestApp } from './create-test-app.js';

/** Envío de push falso de clients. */
export class RecordingClientsPush implements PushSender {
  readonly isConfigured = true;
  readonly sent: { target: PushTarget; payload: Record<string, unknown> }[] =
    [];
  async send(target: PushTarget, payload: string) {
    this.sent.push({ target, payload: JSON.parse(payload) });
  }
}

/** Correo falso: guarda lo que se habría enviado. */
export class RecordingMailSender implements MailSender {
  readonly sent: MailMessage[] = [];
  async send(message: MailMessage) {
    this.sent.push(message);
  }
}

export interface ClientsTestContext {
  app: INestApplication;
  db: ClientsPrismaService;
  mail: RecordingMailSender;
  push: RecordingClientsPush;
  http: () => ReturnType<typeof request>;
}

/** `extra` reemplaza otros adaptadores externos (p. ej. PayPhone o Gemini). */
export async function createClientsApp(
  extra: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<ClientsTestContext> {
  const mail = new RecordingMailSender();
  const push = new RecordingClientsPush();
  const app = await createTestApp((b) =>
    extra(
      b
        .overrideProvider(MAIL_SENDER)
        .useValue(mail)
        .overrideProvider(CLIENTS_PUSH_SENDER)
        .useValue(push),
    ),
  );
  return {
    app,
    mail,
    push,
    db: app.get(ClientsPrismaService),
    http: () => request(app.getHttpServer()),
  };
}

export async function resetClientsDb(db: ClientsPrismaService) {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `public."${t.tablename}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE ${list}, auth.users CASCADE`);
}

/**
 * Crea una cuenta como la dejaba Supabase Auth: bcrypt `$2a$` generado por
 * pgcrypto, más su perfil.
 */
export async function insertAuthUser(
  db: ClientsPrismaService,
  data: {
    email: string;
    password?: string;
    confirmed?: boolean;
    username?: string;
  },
): Promise<string> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO auth.users (email, encrypted_password, email_confirmed_at)
    VALUES (${data.email}, crypt(${data.password ?? 'secreto123'}, gen_salt('bf', 10)),
            ${data.confirmed === false ? null : new Date()})
    RETURNING id`;
  const id = rows[0].id;
  await db.profile.create({
    data: {
      id,
      email: data.email,
      username: data.username ?? data.email.split('@')[0],
    },
  });
  return id;
}

export async function makePlatformAdmin(
  db: ClientsPrismaService,
  userId: string,
  role: 'super_admin' | 'operator' = 'super_admin',
  isActive = true,
) {
  await db.adminUser.create({
    data: { user_id: userId, role, is_active: isActive },
  });
}

export async function accessToken(
  ctx: ClientsTestContext,
  email: string,
  password = 'secreto123',
) {
  const res = await ctx
    .http()
    .post('/clients/auth/token')
    .send({ email, password })
    .expect(200);
  return res.body.access_token as string;
}

/** Espera a que se cumpla una condición asíncrona (colas, sockets). */
export async function eventually<T>(
  fn: () => Promise<T> | T,
  timeoutMs = 5000,
): Promise<T> {
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < timeoutMs) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  throw lastError;
}
