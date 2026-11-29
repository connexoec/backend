import { z } from 'zod';

const nullableString = z.string().nullish();
const numeric = z.union([z.number(), z.string()]).nullish();

export const listInventoryQuery = z.object({
  sede: z.string().default('GLOBAL'),
});

export const addItemSchema = z.object({
  name: z.string(),
  description: nullableString,
  category: nullableString,
  stock_quantity: numeric,
  unit_type: nullableString,
  detail_packaging: nullableString,
  price: numeric,
  sede_id: nullableString,
});

export const editItemSchema = z
  .object({
    name: z.string(),
    description: z.string().nullable(),
    category: z.string().nullable(),
    stock_quantity: z.coerce.number().int(),
    unit_type: z.string().nullable(),
    detail_packaging: z.string().nullable(),
    price: z.coerce.number(),
    sede_id: z.string().nullable(),
  })
  .partial()
  .strict();

export const stockSchema = z.object({
  quantity: z.coerce.number(),
  type: z.enum(['add', 'set', 'sub']).default('add'),
});

export const listRequestsQuery = z.object({
  distributorId: z.uuid().optional(),
});

export const createRequestSchema = z.object({
  distributorId: z.uuid(),
  items: z.unknown(),
  notes: z.string().nullish(),
});

export const requestStatusSchema = z.object({ status: z.string() });
