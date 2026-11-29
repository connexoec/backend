/** Prisma devuelve `numeric` como Decimal; PostgREST lo devolvía como número JSON. */
export function toNumber(
  value: { toNumber(): number } | number | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}
