import { Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

export interface PayphoneSecrets {
  payphone_token: string | null;
  payphone_client_id: string | null;
}

export type SecretsTable = 'payment_secrets' | 'barber_payment_secrets';

/**
 * Credenciales PayPhone de cada negocio. Solo las lee y escribe el dueño
 * (políticas owner_*_payment_secrets); nunca se exponen en el perfil público.
 * `payment_secrets` es de gimnasio/hotel/ecom/gastro y `barber_payment_secrets`, de barbería.
 */
@Injectable()
export class PaymentSecretsService {
  constructor(private readonly db: ClientsPrismaService) {}

  /** `.select('payphone_token, payphone_client_id').eq('profile_id', …).maybeSingle()` */
  async get(
    table: SecretsTable,
    ownerId: string,
  ): Promise<PayphoneSecrets | null> {
    const select = { payphone_token: true, payphone_client_id: true } as const;
    return table === 'payment_secrets'
      ? this.db.paymentSecret.findUnique({
          where: { profile_id: ownerId },
          select,
        })
      : this.db.barberPaymentSecret.findUnique({
          where: { profile_id: ownerId },
          select,
        });
  }

  /** `upsert({ profile_id, … }, { onConflict: 'profile_id' })` */
  async upsert(table: SecretsTable, ownerId: string, secrets: PayphoneSecrets) {
    const data = { ...secrets, updated_at: new Date() };
    if (table === 'payment_secrets') {
      await this.db.paymentSecret.upsert({
        where: { profile_id: ownerId },
        create: { profile_id: ownerId, ...data },
        update: data,
      });
    } else {
      await this.db.barberPaymentSecret.upsert({
        where: { profile_id: ownerId },
        create: { profile_id: ownerId, ...data },
        update: data,
      });
    }
  }
}
