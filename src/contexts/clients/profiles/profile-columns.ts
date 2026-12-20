import { z } from 'zod';
import { Prisma } from '../../../generated/prisma-clients/client.js';

/**
 * Columnas de `profiles` que el dueño puede escribir: todas menos `id`, igual
 * que la política RLS owner_update_profile (`auth.uid() = id`, sin restringir
 * columnas). El tipo de cada valor lo valida Prisma contra el esquema real.
 */
export const PROFILE_WRITABLE_COLUMNS: readonly string[] = Object.values(
  Prisma.ProfileScalarFieldEnum,
).filter((column) => column !== 'id');

const writable = new Set(PROFILE_WRITABLE_COLUMNS);

export const profileChangesSchema = z
  .record(z.string(), z.unknown())
  .superRefine((value, ctx) => {
    for (const key of Object.keys(value)) {
      if (!writable.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `Could not find the '${key}' column of 'profiles'`,
          path: [key],
        });
      }
    }
  });
