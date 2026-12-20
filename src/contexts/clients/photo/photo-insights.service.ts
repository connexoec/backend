import { Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { PhotoPublicService } from './photo-public.service.js';

/** get_photo_insights: resumen del estudio (solo ULTRA). Misma consulta que la función SQL. */
@Injectable()
export class PhotoInsightsService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly profiles: BusinessProfileService,
    private readonly photo: PhotoPublicService,
  ) {}

  async insights(owner: string): Promise<unknown> {
    if ((await this.profiles.tier(owner)) !== 'ultra')
      return { ok: false, error: 'plan_required' };
    const { today } = await this.photo.now(owner);
    const [row] = await this.db.$queryRaw<{ out: unknown }[]>`
      WITH p AS (SELECT ${owner}::uuid AS o, ${today}::date AS t, date_trunc('month', ${today}::date::timestamp)::date AS m)
      SELECT jsonb_build_object(
        'ok', true,
        'month_sessions', (SELECT count(*) FROM public.photo_bookings, p WHERE photo_profile_id = p.o AND session_date >= p.m AND session_date < p.m + 31 AND status NOT IN ('cancelada', 'no_show')),
        'month_revenue', COALESCE((SELECT sum(total) FROM public.photo_bookings, p WHERE photo_profile_id = p.o AND session_date >= p.m AND session_date < p.m + 31 AND status IN ('confirmada', 'realizada', 'entregada')), 0),
        'pending_bookings', (SELECT count(*) FROM public.photo_bookings, p WHERE photo_profile_id = p.o AND status = 'pendiente' AND session_date >= p.t),
        'upcoming', (SELECT count(*) FROM public.photo_bookings, p WHERE photo_profile_id = p.o AND status IN ('pendiente', 'confirmada') AND session_date >= p.t),
        'open_quotes', (SELECT count(*) FROM public.photo_quotes, p WHERE photo_profile_id = p.o AND status IN ('nueva', 'contactado', 'cotizada')),
        'deposits_pending', COALESCE((SELECT sum(deposit_required) FROM public.photo_bookings, p WHERE photo_profile_id = p.o AND payment_status = 'pendiente' AND status IN ('pendiente', 'confirmada')), 0),
        'active_galleries', (SELECT count(*) FROM public.photo_galleries, p WHERE photo_profile_id = p.o AND status = 'activa'),
        'selections_waiting', (SELECT count(*) FROM public.photo_galleries, p WHERE photo_profile_id = p.o AND status = 'activa' AND favorites_sent_at IS NOT NULL),
        'top_packages', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', n, 'count', c, 'revenue', r) ORDER BY c DESC, r DESC)
                                   FROM (SELECT package_name AS n, count(*) AS c, COALESCE(sum(total), 0) AS r FROM public.photo_bookings, p
                                         WHERE photo_profile_id = p.o AND status NOT IN ('cancelada', 'no_show') AND session_date >= p.t - 180
                                         GROUP BY package_name ORDER BY count(*) DESC, COALESCE(sum(total), 0) DESC LIMIT 5) t), '[]'::jsonb),
        'by_kind', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', k, 'count', c))
                              FROM (SELECT COALESCE(package_kind, 'sesion') AS k, count(*) AS c FROM public.photo_bookings, p
                                    WHERE photo_profile_id = p.o AND status NOT IN ('cancelada', 'no_show') AND session_date >= p.t - 180
                                    GROUP BY 1 ORDER BY 2 DESC) t), '[]'::jsonb),
        'demand', COALESCE((SELECT jsonb_agg(jsonb_build_object('type', ty, 'count', c))
                             FROM (SELECT lower(session_type) AS ty, count(*) AS c FROM public.photo_quotes, p
                                   WHERE photo_profile_id = p.o AND created_at > now() - interval '180 days'
                                   GROUP BY 1 ORDER BY 2 DESC LIMIT 5) t), '[]'::jsonb),
        'by_month', COALESCE((SELECT jsonb_agg(jsonb_build_object('month', to_char(mm.d, 'YYYY-MM'),
                               'sessions', (SELECT count(*) FROM public.photo_bookings b WHERE b.photo_profile_id = p.o AND b.status NOT IN ('cancelada', 'no_show') AND date_trunc('month', b.session_date::timestamp) = mm.d),
                               'revenue', COALESCE((SELECT sum(b.total) FROM public.photo_bookings b WHERE b.photo_profile_id = p.o AND b.status IN ('confirmada', 'realizada', 'entregada') AND date_trunc('month', b.session_date::timestamp) = mm.d), 0))
                               ORDER BY mm.d)
                             FROM p, generate_series(p.m::timestamp - interval '5 months', p.m::timestamp, interval '1 month') AS mm(d)), '[]'::jsonb)
      ) AS out`;
    return row.out;
  }
}
