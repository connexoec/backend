import { z } from 'zod';

const nullableString = z.string().nullish();
const isoDate = z.coerce.date();

export const registerSaleSchema = z.object({
  userId: z.uuid(),
  planKey: z.string(),
  billingCycle: z.enum(['monthly', 'annually']).optional(),
  sedeId: nullableString,
  customer: z.object({
    name: nullableString,
    phone: nullableString,
    email: nullableString,
    company: nullableString,
    notes: nullableString,
    profileType: nullableString,
  }),
});

export const listSalesQuery = z.object({
  sellerId: z.uuid(),
  desde: isoDate.optional(),
});

export const countSalesQuery = z.object({ sellerId: z.uuid() });

export const teamSalesQuery = z.object({
  userId: z.uuid(),
  role: z.string(),
  desde: isoDate.optional(),
});

export const teamCountQuery = z.object({ userId: z.uuid(), role: z.string() });

export const deleteSaleQuery = z.object({ userId: z.uuid() });

/** Columnas editables de `sales`. */
export const updateSaleSchema = z
  .object({
    created_at: isoDate,
    seller_id: z.uuid().nullable(),
    plan_type: z.string().nullable(),
    amount: z.coerce.number(),
    commission_earned: z.coerce.number(),
    customer_name: z.string().nullable(),
    customer_phone: z.string().nullable(),
    customer_email: z.string().nullable(),
    customer_company: z.string().nullable(),
    customer_notes: z.string().nullable(),
    status: z.string().nullable(),
    sede_id: z.string().nullable(),
    profile_type: z.string().nullable(),
  })
  .partial()
  .strict();
