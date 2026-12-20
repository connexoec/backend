import { Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

export type BusinessTier = 'conecta' | 'pro' | 'ultra';
export type SettingsColumn =
  | 'gym_settings'
  | 'stage_settings'
  | 'hotel_settings'
  | 'photo_settings'
  | 'books_settings';
export type BusinessSettings = Record<string, unknown>;

/** `settings->>'clave'`: el valor como texto (null si no existe). */
export function settingText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}

/** Port de `_<vertical>_plan` y `_<vertical>_settings` (leen `profiles`). */
@Injectable()
export class BusinessProfileService {
  constructor(private readonly db: ClientsPrismaService) {}

  /** pro/ultra o, si no, 'conecta'. */
  async tier(profileId: string): Promise<BusinessTier> {
    const p = await this.db.profile.findUnique({
      where: { id: profileId },
      select: { plan: true },
    });
    const plan = (p?.plan ?? '').toLowerCase();
    return plan === 'pro' || plan === 'ultra' ? plan : 'conecta';
  }

  /** `COALESCE(<columna>, '{}')` */
  async settings(
    profileId: string,
    column: SettingsColumn,
  ): Promise<BusinessSettings> {
    const p = (await this.db.profile.findUnique({
      where: { id: profileId },
      select: { [column]: true },
    })) as Record<string, unknown> | null;
    const s = p?.[column];
    return s && typeof s === 'object' && !Array.isArray(s)
      ? (s as BusinessSettings)
      : {};
  }
}
