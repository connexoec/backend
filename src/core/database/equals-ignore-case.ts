/**
 * Filtro de Prisma para igualdad sin distinguir mayúsculas
 * (`lower(col) = lower(valor)` en SQL).
 *
 * Prisma traduce `equals` + `mode: 'insensitive'` a `ILIKE`, así que `%` y `_`
 * del valor actuarían como comodines (con `'%'` coincidiría cualquier código
 * o correo). Se escapan para que la comparación sea exacta.
 */
export function equalsIgnoreCase(value: string) {
  return {
    equals: value.replace(/[\\%_]/g, '\\$&'),
    mode: 'insensitive' as const,
  };
}
