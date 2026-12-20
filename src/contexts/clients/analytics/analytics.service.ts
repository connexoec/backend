import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';

export const DEFAULT_TZ = 'America/Guayaquil';
const VIEW_DEDUP_MS = 30 * 60 * 1000;

export interface TrackInput {
  ownerId: string;
  device?: string | null;
  visitor?: string | null;
}

/** 'mobile' | 'desktop' | null, como lower(nullif(btrim(device), '')). */
export function normalizeDevice(
  device: string | null | undefined,
): 'mobile' | 'desktop' | null {
  const value = (device ?? '').trim().toLowerCase();
  return value === 'mobile' || value === 'desktop' ? value : null;
}

const clip = (value: string | null | undefined, max: number) =>
  value == null ? null : value.slice(0, max);

/** Telemetría del perfil público (profile_events) y su resumen para el dueño. */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly db: ClientsPrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Port de track_profile_view. Es silencioso a propósito: es telemetría y no
   * debe romper el perfil. El dueño viéndose no cuenta; un mismo visitante
   * cuenta una vez cada 30 minutos.
   */
  async trackView(
    input: TrackInput & { referrer?: string | null },
    viewerId?: string,
  ) {
    if (!(await this.ownerExists(input.ownerId)) || viewerId === input.ownerId)
      return;
    if (input.visitor) {
      const recent = await this.db.profileEvent.count({
        where: {
          profile_id: input.ownerId,
          event_type: 'view',
          visitor_id: input.visitor,
          created_at: {
            gt: new Date(this.clock.now().getTime() - VIEW_DEDUP_MS),
          },
        },
      });
      if (recent > 0) return;
    }
    const referrer = (input.referrer ?? '').trim();
    await this.db.profileEvent.create({
      data: {
        profile_id: input.ownerId,
        event_type: 'view',
        device: normalizeDevice(input.device),
        referrer: referrer ? referrer.slice(0, 300) : null,
        visitor_id: clip(input.visitor, 64),
      },
    });
  }

  /** Port de track_link_click: registra el clic y suma clickCount del enlace. */
  async trackClick(
    input: TrackInput & { linkId?: string | null },
    viewerId?: string,
  ) {
    if (!(await this.ownerExists(input.ownerId)) || viewerId === input.ownerId)
      return;
    if (input.linkId) {
      const owns = await this.db.link.count({
        where: { id: input.linkId, userId: input.ownerId },
      });
      if (!owns) return;
    }
    await this.db.$transaction(async (tx) => {
      await tx.profileEvent.create({
        data: {
          profile_id: input.ownerId,
          event_type: 'click',
          link_id: input.linkId ?? null,
          device: normalizeDevice(input.device),
          visitor_id: clip(input.visitor, 64),
        },
      });
      if (input.linkId) {
        await tx.$executeRaw`
          UPDATE public.links SET "clickCount" = coalesce("clickCount", 0) + 1 WHERE id = ${input.linkId}::uuid`;
      }
    });
  }

  /** Port de get_profile_analytics: solo el dueño ve sus números. */
  async summary(ownerId: string, viewerId: string, days = 90, tz = DEFAULT_TZ) {
    if (viewerId !== ownerId) throw new ForbiddenException('no_autorizado');
    const span = Math.max(1, Math.min(days ?? 90, 365));
    const zone = await this.validTimezone(tz);
    const from = new Date(this.clock.now().getTime() - span * 24 * 3600 * 1000);

    const [result] = await this.db.$queryRaw<
      { data: Record<string, unknown> }[]
    >`
      WITH ev AS (
        SELECT event_type, link_id, device, referrer, created_at AT TIME ZONE ${zone} AS local_at
          FROM public.profile_events
         WHERE profile_id = ${ownerId}::uuid AND created_at >= ${from}
      )
      SELECT jsonb_build_object(
        'totalViews',  (SELECT count(*) FROM ev WHERE event_type = 'view'),
        'totalClicks', (SELECT count(*) FROM ev WHERE event_type = 'click'),
        'devices', jsonb_build_object(
          'mobile',  (SELECT count(*) FROM ev WHERE event_type = 'view' AND device = 'mobile'),
          'desktop', (SELECT count(*) FROM ev WHERE event_type = 'view' AND device = 'desktop')
        ),
        'referrers', coalesce((
          SELECT jsonb_agg(jsonb_build_object('source', src, 'count', n) ORDER BY n DESC)
            FROM (
              SELECT coalesce(nullif(referrer, ''), 'Directo') AS src, count(*) AS n
                FROM ev WHERE event_type = 'view'
               GROUP BY 1 ORDER BY n DESC LIMIT 8
            ) r
        ), '[]'::jsonb),
        'linkClicks', coalesce((
          SELECT jsonb_object_agg(link_id::text, n)
            FROM (SELECT link_id, count(*) AS n FROM ev
                   WHERE event_type = 'click' AND link_id IS NOT NULL GROUP BY link_id) lc
        ), '{}'::jsonb),
        'heatmap', coalesce((
          SELECT jsonb_agg(jsonb_build_object('d', d, 'h', h, 'n', n))
            FROM (
              SELECT (extract(isodow FROM local_at)::int - 1) AS d,
                     extract(hour FROM local_at)::int AS h,
                     count(*) AS n
                FROM ev GROUP BY 1, 2
            ) hm
        ), '[]'::jsonb),
        'tz', ${zone}::text,
        'days', ${span}::int
      ) AS data`;
    return result.data;
  }

  /** Zona válida para Postgres; si no, la de Ecuador (como el original). */
  private async validTimezone(tz: string | null | undefined): Promise<string> {
    const zone = (tz ?? '').trim() || DEFAULT_TZ;
    try {
      await this.db.$queryRaw`SELECT now() AT TIME ZONE ${zone}`;
      return zone;
    } catch {
      return DEFAULT_TZ;
    }
  }

  private async ownerExists(ownerId: string) {
    return (await this.db.profile.count({ where: { id: ownerId } })) > 0;
  }
}
