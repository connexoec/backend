/**
 * Reglas de precio, etiqueta, notas y comisión de dataService.registerSale.
 * Funciones puras: mismos valores que el original.
 */
export type BillingCycle = 'monthly' | 'annually';

const PRICES: Record<string, { monthly: number; annually: number }> = {
  PRO: { monthly: 9.0, annually: 97.0 },
  ULTRA: { monthly: 17.0, annually: 197.0 },
  CONNECTA: { monthly: 0, annually: 0 },
};

/** Comisión base si el vendedor está certificado pero su tasa calculada es 0. */
export const CERTIFIED_FALLBACK_RATE = 0.07;

export function basePrice(planKey: string, cycle: BillingCycle): number {
  return PRICES[planKey]?.[cycle] ?? 0;
}

export function planLabel(planKey: string, cycle: BillingCycle): string {
  if (planKey === 'CONNECTA') return 'CONNECTA 7 DIAS';
  return `${planKey} ${cycle === 'monthly' ? 'MENSUAL' : 'ANUAL'}`;
}

export function saleNotes(
  planKey: string,
  cycle: BillingCycle,
  notes: string | null | undefined,
  now: Date,
): string | null {
  const prefix =
    planKey === 'CONNECTA'
      ? '[PRUEBA GRATUITA: 7 DÍAS]'
      : cycle === 'monthly'
        ? `[COBRO MENSUAL: DÍA ${now.getDate()} DE CADA MES]`
        : null;
  if (!prefix) return notes || null;
  return notes ? `${prefix} ${notes}` : prefix;
}

export function effectiveRate(isCertified: boolean, rate: number): number {
  return isCertified && rate === 0 ? CERTIFIED_FALLBACK_RATE : rate;
}

export function commission(
  planKey: string,
  price: number,
  isCertified: boolean,
  rate: number,
): number {
  if (planKey === 'CONNECTA') return 0;
  const r = effectiveRate(isCertified, rate);
  return isCertified && r > 0 ? price * r : 0;
}
