import { z } from 'zod';

const period = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Periodo inválido (AAAA-MM)');
const concept = z.enum(['COMISIONES', 'BONO', 'COMISIONES_BONO']);
const status = z.enum(['PENDIENTE', 'FACTURADA', 'PAGADA']);
const amount = z.coerce.number().min(0);

/** Mismas restricciones que los CHECK de la tabla `payouts`. */
export const createPayoutSchema = z
  .object({
    seller_id: z.uuid(),
    period,
    concept: concept.optional(),
    amount,
    status: status.optional(),
    invoice_number: z.string().nullish(),
    paid_at: z.coerce.date().nullish(),
    notes: z.string().nullish(),
  })
  .strict();

export const updatePayoutSchema = z
  .object({
    period,
    concept,
    amount,
    status,
    invoice_number: z.string().nullable(),
    paid_at: z.coerce.date().nullable(),
    notes: z.string().nullable(),
  })
  .partial()
  .strict();

export const listPayoutsQuery = z.object({ seller_id: z.uuid() });
