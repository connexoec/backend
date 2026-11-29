import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  PUSH_SENDER,
  type PushSender,
  type PushTarget,
} from '../../src/contexts/sellers/push/push-sender.js';
import { SellersPrismaService } from '../../src/core/database/sellers-prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { TEST_ENV } from './test-env.js';

/** Envío de push falso: registra lo que se habría mandado. */
export class RecordingPushSender implements PushSender {
  readonly isConfigured = true;
  readonly sent: { target: PushTarget; payload: Record<string, unknown> }[] =
    [];
  async send(target: PushTarget, payload: string) {
    this.sent.push({ target, payload: JSON.parse(payload) });
  }
}

export interface SellersTestContext {
  app: INestApplication;
  db: SellersPrismaService;
  push: RecordingPushSender;
  http: () => ReturnType<typeof request>;
}

export async function createSellersApp(): Promise<SellersTestContext> {
  const push = new RecordingPushSender();
  const app = await createTestApp((b) =>
    b.overrideProvider(PUSH_SENDER).useValue(push),
  );
  return {
    app,
    push,
    db: app.get(SellersPrismaService),
    http: () => request(app.getHttpServer()),
  };
}

export async function resetSellersDb(db: SellersPrismaService) {
  await db.$executeRaw`TRUNCATE public.profiles, public.sales, public.inventory,
    public.inventory_requests, public.notifications, public.push_subscriptions,
    public.sedes, public.academy_courses, public.payouts CASCADE`;
}

/** Crea un perfil directo en la base con clave hasheada por pgcrypto (como la migración). */
export async function insertProfile(
  db: SellersPrismaService,
  data: {
    email: string;
    password?: string;
    role?: string;
    full_name?: string;
    parent_id?: string | null;
    is_certified?: boolean;
    tier?: string | null;
    sede_asignada?: string | null;
    wallet_balance?: number;
  },
): Promise<string> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO public.profiles (email, password_hash, role, full_name, parent_id, is_certified, tier, sede_asignada, wallet_balance)
    VALUES (
      ${data.email},
      crypt(${data.password ?? 'connexo123'}, gen_salt('bf', 10)),
      ${data.role ?? 'SELLER'},
      ${data.full_name ?? null},
      ${data.parent_id ?? null}::uuid,
      ${data.is_certified ?? true},
      ${data.tier ?? null},
      ${data.sede_asignada ?? null},
      ${data.wallet_balance ?? 0}
    )
    RETURNING id`;
  return rows[0].id;
}

export async function loginToken(
  ctx: SellersTestContext,
  email: string,
  password = 'connexo123',
) {
  const res = await ctx
    .http()
    .post('/sellers/auth/login')
    .send({ email, password })
    .expect(200);
  return res.body.token as string;
}

/** Token del admin maestro configurado en TEST_ENV. */
export function masterToken(ctx: SellersTestContext) {
  return loginToken(
    ctx,
    TEST_ENV.SELLERS_MASTER_ADMIN_EMAIL,
    TEST_ENV.SELLERS_MASTER_ADMIN_PASSWORD,
  );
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
