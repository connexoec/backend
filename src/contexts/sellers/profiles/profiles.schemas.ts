import { z } from 'zod';

export const uuidParam = z.uuid();

const nullableString = z.string().nullable();
const nullableDate = z.coerce.date().nullable();

export const addTeamMemberSchema = z.object({
  name: z.string().optional(),
  email: z.string(),
  password: z.string().optional(),
  role: z.string().optional(),
  tier: nullableString.optional(),
  sede_asignada: nullableString.optional(),
});

/** Columnas editables de `profiles` (las mismas que aceptaba PostgREST, menos id/created_at). */
export const updateProfileSchema = z
  .object({
    full_name: nullableString,
    email: nullableString,
    password: z.string(),
    role: z.string(),
    tier: nullableString,
    tier_start_date: nullableDate,
    is_certified: z.boolean(),
    wallet_balance: z.coerce.number(),
    parent_id: z.uuid().nullable(),
    sede_asignada: nullableString,
    badges: z.unknown(),
    avatar_url: nullableString,
    ruc: nullableString,
    terms_accepted_at: nullableDate,
    terms_version: nullableString,
  })
  .partial()
  .strict();

export const badgesSchema = z.object({ badges: z.unknown() });
