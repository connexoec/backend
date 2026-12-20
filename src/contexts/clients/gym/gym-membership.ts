import { daysBetween } from '../shared/business-time.js';

export type MemberState =
  'baja' | 'congelado' | 'sin_plan' | 'vencido' | 'por_vencer' | 'activo';

/** _gym_member_state */
export function memberState(
  status: string,
  endDate: string | null,
  today: string,
): MemberState {
  if (status === 'baja') return 'baja';
  if (status === 'congelado') return 'congelado';
  if (endDate === null) return 'sin_plan';
  if (endDate < today) return 'vencido';
  if (daysBetween(endDate, today) <= 7) return 'por_vencer';
  return 'activo';
}
