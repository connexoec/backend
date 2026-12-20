import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { PaymentSecretsService } from '../shared/payment-secrets.service.js';
import { PAYPHONE_GATEWAY, type PayphoneGateway } from './payphone.gateway.js';

export interface PayphoneChargeInput {
  profile_id?: string | null;
  amount?: unknown;
  orderId?: string | null;
  reference?: string | null;
  customer?: { email?: string | null; phone?: string | null } | null;
  responseUrl?: string | null;
  cancellationUrl?: string | null;
}

/** Resultado con el código HTTP que devolvía la Edge Function. */
export interface PayphoneOutcome {
  status: number;
  body: Record<string, unknown>;
}

const isOn = (g: unknown) =>
  !!g &&
  typeof g === 'object' &&
  !Array.isArray(g) &&
  !!(g as { payphone?: { enabled?: unknown } }).payphone?.enabled;

/**
 * Port de la Edge Function payphone-process: inicia un cobro con PayPhone.
 * El token nunca viaja del navegador: se lee de los secretos del negocio.
 */
@Injectable()
export class PayphoneService {
  private readonly logger = new Logger(PayphoneService.name);

  constructor(
    private readonly db: ClientsPrismaService,
    private readonly secrets: PaymentSecretsService,
    @Inject(PAYPHONE_GATEWAY) private readonly gateway: PayphoneGateway,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async charge(
    input: PayphoneChargeInput,
    origin: string,
  ): Promise<PayphoneOutcome> {
    const fail = (status: number, error: string) => ({
      status,
      body: { error },
    });
    try {
      const profileId = input.profile_id;
      if (!profileId) return fail(400, 'Falta profile_id.');
      const amount = Number(input.amount);
      if (!Number.isFinite(amount) || amount <= 0)
        return fail(400, 'El monto no es válido.');

      const profile = await this.db.profile.findUnique({
        where: { id: profileId },
      });
      if (!profile) return fail(404, 'Perfil no encontrado.');
      if (!isOn(profile.barber_gateways) && !isOn(profile.payment_gateways)) {
        return fail(400, 'PayPhone no está habilitado para este negocio.');
      }

      let creds: { token: string; storeId: string } | null = null;
      for (const table of [
        'payment_secrets',
        'barber_payment_secrets',
      ] as const) {
        const s = await this.secrets.get(table, profileId);
        if (s?.payphone_token && s.payphone_client_id) {
          creds = { token: s.payphone_token, storeId: s.payphone_client_id };
          break;
        }
      }
      if (!creds)
        return fail(400, 'El negocio no ha terminado de configurar PayPhone.');

      // PayPhone usa centavos y exige amount = amountWithoutTax + amountWithTax + tax + service + tip.
      const cents = Math.round(amount * 100);
      const clientTransactionId = `${profileId.slice(0, 8)}-${this.clock.now().getTime()}`;
      const result = await this.gateway.prepare(creds.token, {
        amount: cents,
        amountWithoutTax: cents,
        amountWithTax: 0,
        tax: 0,
        service: 0,
        tip: 0,
        currency: 'USD',
        clientTransactionId,
        storeId: creds.storeId,
        reference:
          input.reference || `Pago ${profile.displayName || 'Connexo'}`,
        responseUrl: input.responseUrl || origin || undefined,
        cancellationUrl: input.cancellationUrl || origin || undefined,
        email: input.customer?.email || undefined,
        phoneNumber: input.customer?.phone || undefined,
      });
      if (!result.ok)
        return fail(
          502,
          'La pasarela rechazó el cobro. Intenta con otro método.',
        );

      const payUrl = result.data?.payWithCard || result.data?.payWithPayPhone;
      if (!payUrl) {
        this.logger.error(
          `PayPhone no devolvió URL de pago ${JSON.stringify(result.data)}`,
        );
        return fail(502, 'La pasarela no devolvió un enlace de pago.');
      }
      return {
        status: 200,
        body: {
          payUrl,
          paymentId: result.data?.paymentId ?? null,
          clientTransactionId,
          orderId: input.orderId ?? clientTransactionId,
        },
      };
    } catch (error) {
      this.logger.error(`payphone-process error ${String(error)}`);
      return fail(500, 'No pudimos iniciar el pago.');
    }
  }
}
