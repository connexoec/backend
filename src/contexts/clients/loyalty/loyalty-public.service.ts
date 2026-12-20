import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { digitsOnly } from '../shared/codes.js';

export type RecordsKind = 'medical' | 'petcare';

/** Tabla de socios y columna del dueño por sistema (get_member_plan). */
const MEMBER_TABLES: Record<string, { table: string; owner: string }> = {
  gastro: { table: 'gastro_clients', owner: 'restaurant_id' },
  barber: { table: 'barber_clients', owner: 'barber_id' },
  ecom: { table: 'ecom_clients', owner: 'seller_id' },
  realty: { table: 'realty_clients', owner: 'agency_profile_id' },
  sublima: { table: 'sublima_clients', owner: 'factory_profile_id' },
  stage: { table: 'stage_fans', owner: 'profile_id' },
};

/** Port de get_medical_records, get_petcare_records y get_member_plan. */
@Injectable()
export class LoyaltyPublicService {
  constructor(private readonly db: ClientsPrismaService) {}

  /** Historial del socio por su código (sin distinguir mayúsculas ni espacios). */
  async records(
    kind: RecordsKind,
    ownerId: string,
    memberCode: string | null | undefined,
  ): Promise<unknown> {
    const table = Prisma.raw(
      kind === 'medical' ? 'public.medical_records' : 'public.petcare_records',
    );
    const [row] = await this.db.$queryRaw<{ out: unknown }[]>`
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'record_date', record_date, 'record_type', record_type, 'pet_name', pet_name,
        'diagnosis', diagnosis, 'treatment', treatment, 'medications', medications,
        'next_visit_date', next_visit_date, 'vet_notes', vet_notes
      ) ORDER BY record_date DESC, created_at DESC), '[]'::jsonb) AS out
      FROM ${table}
      WHERE profile_id = ${ownerId}::uuid AND upper(trim(member_code)) = upper(trim(${memberCode ?? null}::text))`;
    return row.out;
  }

  /** get_member_plan: planes y saldo del socio en la vertical indicada. */
  async memberPlan(
    ownerId: string,
    identifier: string | null | undefined,
    system: string | null | undefined,
  ) {
    const sys = (system ?? '').trim().toLowerCase();
    const q = (identifier ?? '').trim();
    if (!q) return { found: false };
    const target = MEMBER_TABLES[sys];
    if (!target) return { found: false };

    const phone = digitsOnly(identifier);
    const [client] = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM ${Prisma.raw(`public.${target.table}`)}
       WHERE ${Prisma.raw(target.owner)} = ${ownerId}::uuid
         AND (upper(coalesce(member_code, '')) = upper(${q})
              OR lower(coalesce(email, '')) = lower(${q})
              OR (${phone} <> '' AND regexp_replace(coalesce(phone, ''), '\\D', '', 'g') = ${phone}))
       LIMIT 1`;
    if (!client) return { found: false };

    const plans = await this.db.memberPlan.findMany({
      where: { owner_id: ownerId, system: sys, client_id: client.id },
    });
    if (plans.length === 0) return { found: true, has_plan: false };

    const due = (p: (typeof plans)[number]) => p.plan_total.minus(p.plan_paid);
    const sorted = [...plans].sort(
      (a, b) =>
        due(b).comparedTo(due(a)) ||
        a.created_at.getTime() - b.created_at.getTime(),
    );
    const total = plans.reduce(
      (s, p) => s.plus(p.plan_total),
      new Prisma.Decimal(0),
    );
    const paid = plans.reduce(
      (s, p) => s.plus(p.plan_paid),
      new Prisma.Decimal(0),
    );
    return {
      found: true,
      has_plan: true,
      plans: sorted.map((p) => ({
        id: p.id,
        name: p.plan_name,
        period: p.plan_period,
        total: p.plan_total.toNumber(),
        paid: p.plan_paid.toNumber(),
        due: Prisma.Decimal.max(due(p), 0).toNumber(),
        installments_total: p.installments_total,
        installments_paid: p.installments_paid,
        next_due_date: p.next_due_date ? formatDateOnly(p.next_due_date) : null,
        settled: due(p).lte(0),
      })),
      plan_count: plans.length,
      plan_total: total.toNumber(),
      plan_paid: paid.toNumber(),
      amount_due: Prisma.Decimal.max(total.minus(paid), 0).toNumber(),
      installments_total: plans.reduce((s, p) => s + p.installments_total, 0),
      installments_paid: plans.reduce((s, p) => s + p.installments_paid, 0),
      settled: total.minus(paid).lte(0),
    };
  }
}
