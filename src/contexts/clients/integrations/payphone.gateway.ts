import { Injectable, Logger } from '@nestjs/common';

export const PAYPHONE_PREPARE_URL =
  'https://pay.payphonetodoesposible.com/api/button/Prepare';

export interface PayphonePrepareRequest {
  amount: number;
  amountWithoutTax: number;
  amountWithTax: number;
  tax: number;
  service: number;
  tip: number;
  currency: 'USD';
  clientTransactionId: string;
  storeId: string;
  reference: string;
  responseUrl?: string;
  cancellationUrl?: string;
  email?: string;
  phoneNumber?: string;
}

export type PayphonePrepareResult =
  | {
      ok: true;
      data: {
        payWithCard?: string;
        payWithPayPhone?: string;
        paymentId?: unknown;
      } | null;
    }
  | { ok: false; status: number; data: unknown };

/** Puerto hacia la API de PayPhone (reemplazable en tests). */
export interface PayphoneGateway {
  prepare(
    token: string,
    payload: PayphonePrepareRequest,
  ): Promise<PayphonePrepareResult>;
}

export const PAYPHONE_GATEWAY = Symbol('PAYPHONE_GATEWAY');

@Injectable()
export class HttpPayphoneGateway implements PayphoneGateway {
  private readonly logger = new Logger(HttpPayphoneGateway.name);

  async prepare(
    token: string,
    payload: PayphonePrepareRequest,
  ): Promise<PayphonePrepareResult> {
    const resp = await fetch(PAYPHONE_PREPARE_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await resp
      .json()
      .catch(() => null)) as PayphonePrepareResult['data'];
    if (!resp.ok) {
      // El detalle de PayPhone puede traer datos del comercio: solo al log.
      this.logger.error(
        `PayPhone Prepare falló ${resp.status} ${JSON.stringify(data)}`,
      );
      return { ok: false, status: resp.status, data };
    }
    return {
      ok: true,
      data: data as {
        payWithCard?: string;
        payWithPayPhone?: string;
        paymentId?: unknown;
      } | null,
    };
  }
}
