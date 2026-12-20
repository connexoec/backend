import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { equalsIgnoreCase } from '../../../core/database/equals-ignore-case.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { clamp, clip, validTimeZone } from '../shared/business-time.js';
import { blankToNull } from '../shared/codes.js';
import { BooksPublicService } from './books-public.service.js';
import { BooksGiftcards } from './books.tables.js';

const round2 = (d: Prisma.Decimal) =>
  d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/** RPC del panel de la librería (auth.uid() = dueño) y lecturas públicas agregadas. */
@Injectable()
export class BooksOwnerService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly profiles: BusinessProfileService,
    private readonly books: BooksPublicService,
    private readonly giftcards: BooksGiftcards,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** books_activate_giftcard */
  async activateGiftcard(owner: string, id: string) {
    return this.db.$transaction(async (tx) => {
      const [g] = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id, status FROM public.books_giftcards
         WHERE id = ${id}::uuid AND shop_profile_id = ${owner}::uuid FOR UPDATE`;
      if (!g) return { ok: false, error: 'not_found' };
      if (g.status !== 'pendiente')
        return { ok: false, error: 'bad_state', status: g.status };
      const old = await tx.booksGiftcard.findUniqueOrThrow({ where: { id } });
      const row = await tx.booksGiftcard.update({
        where: { id },
        data: { status: 'activa' },
      });
      await this.giftcards.emit('UPDATE', row, old);
      return { ok: true };
    });
  }

  /** books_redeem_giftcard */
  async redeemGiftcard(
    owner: string,
    code: string | null | undefined,
    amount: number | null | undefined,
    note?: string | null,
  ) {
    const amt = round2(new Prisma.Decimal(amount ?? 0));
    if (amt.lte(0)) return { ok: false, error: 'bad_amount' };
    return this.db.$transaction(async (tx) => {
      const g = await tx.booksGiftcard.findFirst({
        where: {
          shop_profile_id: owner,
          code: equalsIgnoreCase((code ?? '').trim()),
        },
      });
      if (!g) return { ok: false, error: 'not_found' };
      await tx.$executeRaw`SELECT 1 FROM public.books_giftcards WHERE id = ${g.id}::uuid FOR UPDATE`;
      const current = await tx.booksGiftcard.findUniqueOrThrow({
        where: { id: g.id },
      });
      if (current.status !== 'activa')
        return { ok: false, error: 'not_active', status: current.status };
      if (amt.gt(current.balance))
        return {
          ok: false,
          error: 'insufficient',
          balance: current.balance.toNumber(),
        };
      const balance = current.balance.minus(amt);
      const uses = Array.isArray(current.uses) ? current.uses : [];
      const row = await tx.booksGiftcard.update({
        where: { id: g.id },
        data: {
          balance,
          status: balance.lte(0) ? 'agotada' : 'activa',
          uses: [
            ...uses,
            {
              at: this.clock.now().toISOString(),
              amount: amt.toNumber(),
              note: clip(blankToNull(note), 160),
            },
          ] as Prisma.InputJsonArray,
        },
      });
      await this.giftcards.emit('UPDATE', row, current);
      return {
        ok: true,
        balance: row.balance.toNumber(),
        status: row.status,
        code: row.code,
      };
    });
  }

  /** get_books_events: próximos eventos publicados con cupos (solo ULTRA). */
  async events(shopId: string): Promise<unknown> {
    if ((await this.profiles.tier(shopId)) !== 'ultra') return [];
    const today = await this.books.today(shopId);
    const [row] = await this.db.$queryRaw<{ out: unknown }[]>`
      SELECT COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', e.id, 'title', e.title, 'description', e.description, 'kind', e.kind, 'event_date', e.event_date,
          'start_time', e.start_time, 'end_time', e.end_time, 'location', e.location, 'capacity', e.capacity,
          'price', e.price, 'image_url', e.image_url, 'host_name', e.host_name,
          'seats_taken', s.taken,
          'seats_left', CASE WHEN e.capacity IS NULL THEN NULL ELSE GREATEST(e.capacity - s.taken, 0) END
        ) ORDER BY e.event_date, e.start_time)
        FROM public.books_events e
        CROSS JOIN LATERAL (
          SELECT COALESCE(sum(r.seats), 0)::int AS taken FROM public.books_event_rsvps r
          WHERE r.event_id = e.id AND r.status IN ('confirmada', 'asistio')) s
        WHERE e.shop_profile_id = ${shopId}::uuid AND e.is_published AND e.event_date >= ${today}::date
      ), '[]'::jsonb) AS out`;
    return row.out;
  }

  /** get_books_lists: listas escolares activas con sus títulos (PRO/ULTRA). */
  async lists(shopId: string): Promise<unknown> {
    if ((await this.profiles.tier(shopId)) === 'conecta') return [];
    const [row] = await this.db.$queryRaw<{ out: unknown }[]>`
      SELECT COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', l.id, 'name', l.name, 'school', l.school, 'grade', l.grade, 'description', l.description,
          'items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'title_id', t.id, 'qty', q.qty, 'title', t.title, 'author', t.author, 'cover_url', t.cover_url,
              'price', t.price, 'stock', t.stock,
              'available', t.is_available AND (t.stock IS NULL OR t.stock > 0)) ORDER BY q.ord)
            FROM (SELECT (e.value->>'title_id')::uuid AS tid,
                         GREATEST(COALESCE(NULLIF(e.value->>'qty', '')::int, 1), 1) AS qty,
                         e.ordinality AS ord
                  FROM jsonb_array_elements(l.items) WITH ORDINALITY AS e(value, ordinality)
                  WHERE COALESCE(e.value->>'title_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') q
            JOIN public.books_titles t ON t.id = q.tid AND t.shop_profile_id = l.shop_profile_id
          ), '[]'::jsonb)
        ) ORDER BY l.sort_order, l.name)
        FROM public.books_lists l
        WHERE l.shop_profile_id = ${shopId}::uuid AND l.is_active
      ), '[]'::jsonb) AS out`;
    return row.out;
  }

  /** get_books_insights (solo ULTRA). Misma consulta que la función SQL. */
  async insights(owner: string, days?: number | null): Promise<unknown> {
    if ((await this.profiles.tier(owner)) !== 'ultra')
      return { ok: false, error: 'plan_required' };
    const d = clamp(days ?? 90, 7, 730);
    const settings = await this.profiles.settings(owner, 'books_settings');
    const tz = validTimeZone(settings.timezone);
    const today = await this.books.today(owner);
    const [row] = await this.db.$queryRaw<{ out: unknown }[]>`
      WITH p AS (SELECT ${owner}::uuid AS o, ${d}::int AS days, ${tz}::text AS tz,
                        now() - make_interval(days => ${d}::int) AS since, ${today}::date AS t)
      SELECT jsonb_build_object(
        'ok', true, 'days', p.days,
        'totals', (SELECT jsonb_build_object(
            'orders',     count(*) FILTER (WHERE status <> 'cancelado'),
            'revenue',    COALESCE(sum(total) FILTER (WHERE status <> 'cancelado'), 0),
            'units',      COALESCE(sum(items_count) FILTER (WHERE status <> 'cancelado'), 0),
            'avg_ticket', COALESCE(round(avg(total) FILTER (WHERE status <> 'cancelado'), 2), 0),
            'delivered',  count(*) FILTER (WHERE status = 'entregado'),
            'cancelled',  count(*) FILTER (WHERE status = 'cancelado'),
            'unpaid',     COALESCE(sum(total) FILTER (WHERE status <> 'cancelado' AND payment_status = 'pendiente'), 0))
          FROM public.books_orders WHERE shop_profile_id = p.o AND created_at >= p.since),
        'top_titles', COALESCE((SELECT jsonb_agg(jsonb_build_object('title_id', x.tid, 'title', x.title, 'author', x.author,
              'units', x.units, 'revenue', x.revenue) ORDER BY x.units DESC, x.revenue DESC)
          FROM (SELECT i.value->>'title_id' AS tid, max(i.value->>'title') AS title, max(i.value->>'author') AS author,
                       sum((i.value->>'qty')::int) AS units, sum((i.value->>'total')::numeric) AS revenue
                FROM public.books_orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) AS i
                WHERE o.shop_profile_id = p.o AND o.status <> 'cancelado' AND o.created_at >= p.since
                GROUP BY 1 ORDER BY sum((i.value->>'qty')::int) DESC, sum((i.value->>'total')::numeric) DESC LIMIT 10) x), '[]'::jsonb),
        'top_categories', COALESCE((SELECT jsonb_agg(jsonb_build_object('category', c.cat, 'units', c.units, 'revenue', c.revenue)
              ORDER BY c.revenue DESC)
          FROM (SELECT COALESCE(NULLIF(t.category, ''), 'Sin género') AS cat,
                       sum((i.value->>'qty')::int) AS units, sum((i.value->>'total')::numeric) AS revenue
                FROM public.books_orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) AS i
                LEFT JOIN public.books_titles t ON t.id = NULLIF(i.value->>'title_id', '')::uuid
                WHERE o.shop_profile_id = p.o AND o.status <> 'cancelado' AND o.created_at >= p.since
                GROUP BY 1 ORDER BY sum((i.value->>'total')::numeric) DESC LIMIT 8) c), '[]'::jsonb),
        'monthly', COALESCE((SELECT jsonb_agg(jsonb_build_object('month', to_char(m.d, 'YYYY-MM'),
              'orders', COALESCE(s.n, 0), 'revenue', COALESCE(s.r, 0)) ORDER BY m.d)
          FROM generate_series(date_trunc('month', p.t::timestamp) - interval '5 months', date_trunc('month', p.t::timestamp), interval '1 month') AS m(d)
          LEFT JOIN (SELECT date_trunc('month', created_at AT TIME ZONE p.tz) AS mm, count(*) AS n, sum(total) AS r
                     FROM public.books_orders, p WHERE shop_profile_id = p.o AND status <> 'cancelado' GROUP BY 1) s ON s.mm = m.d), '[]'::jsonb),
        'daily', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', to_char(g.d, 'YYYY-MM-DD'),
              'orders', COALESCE(s.n, 0), 'revenue', COALESCE(s.r, 0)) ORDER BY g.d)
          FROM generate_series((p.t - 13)::timestamp, p.t::timestamp, interval '1 day') AS g(d)
          LEFT JOIN (SELECT (created_at AT TIME ZONE p.tz)::date AS dd, count(*) AS n, sum(total) AS r
                     FROM public.books_orders, p WHERE shop_profile_id = p.o AND status <> 'cancelado'
                       AND created_at >= now() - interval '20 days' GROUP BY 1) s ON s.dd = g.d::date), '[]'::jsonb),
        'waiting', COALESCE((SELECT jsonb_agg(jsonb_build_object('title_id', w.title_id, 'title', t.title, 'author', t.author,
              'waiting', w.n, 'stock', t.stock) ORDER BY w.n DESC)
          FROM (SELECT title_id, count(*) AS n FROM public.books_waitlist, p
                WHERE shop_profile_id = p.o AND NOT notified GROUP BY 1 ORDER BY count(*) DESC LIMIT 10) w
          JOIN public.books_titles t ON t.id = w.title_id), '[]'::jsonb),
        'requested', COALESCE((SELECT jsonb_agg(jsonb_build_object('title', r.t, 'author', r.a, 'times', r.n) ORDER BY r.n DESC)
          FROM (SELECT lower(btrim(title_wanted)) AS k, max(title_wanted) AS t, max(author) AS a, count(*) AS n
                FROM public.books_requests, p WHERE shop_profile_id = p.o AND status NOT IN ('cancelado', 'entregado')
                GROUP BY 1 ORDER BY count(*) DESC LIMIT 8) r), '[]'::jsonb),
        'open_requests', (SELECT count(*) FROM public.books_requests WHERE shop_profile_id = p.o AND status IN ('recibido', 'buscando', 'cotizado')),
        'low_stock', COALESCE((SELECT jsonb_agg(jsonb_build_object('title_id', l.id, 'title', l.title, 'author', l.author,
              'stock', l.stock, 'sold', l.sold_count) ORDER BY l.sold_count DESC, l.stock)
          FROM (SELECT id, title, author, stock, sold_count FROM public.books_titles, p
                WHERE shop_profile_id = p.o AND is_available AND stock IS NOT NULL AND stock <= 3 AND sold_count > 0
                ORDER BY sold_count DESC, stock LIMIT 10) l), '[]'::jsonb),
        'slow_stock', COALESCE((SELECT jsonb_agg(jsonb_build_object('title_id', dd.id, 'title', dd.title, 'author', dd.author,
              'stock', dd.stock, 'value', dd.val) ORDER BY dd.val DESC)
          FROM (SELECT id, title, author, stock, round(price * stock, 2) AS val FROM public.books_titles, p
                WHERE shop_profile_id = p.o AND is_available AND stock > 0 AND sold_count = 0
                  AND created_at < now() - interval '90 days'
                ORDER BY price * stock DESC LIMIT 10) dd), '[]'::jsonb),
        'inventory', (SELECT jsonb_build_object('titles', count(*), 'units', COALESCE(sum(stock), 0),
              'value', COALESCE(round(sum(price * stock), 2), 0), 'out_of_stock', count(*) FILTER (WHERE stock = 0))
          FROM public.books_titles WHERE shop_profile_id = p.o),
        'readers', (SELECT jsonb_build_object('total', count(*), 'vip', count(*) FILTER (WHERE is_vip),
              'new', count(*) FILTER (WHERE created_at >= p.since))
          FROM public.books_readers WHERE shop_profile_id = p.o),
        'events', (SELECT jsonb_build_object('upcoming', count(DISTINCT e.id), 'seats', COALESCE(sum(r.seats), 0))
          FROM public.books_events e
          LEFT JOIN public.books_event_rsvps r ON r.event_id = e.id AND r.status IN ('confirmada', 'asistio')
          WHERE e.shop_profile_id = p.o AND e.is_published AND e.event_date >= p.t),
        'giftcards', (SELECT jsonb_build_object('active', count(*) FILTER (WHERE status = 'activa'),
              'outstanding', COALESCE(sum(balance) FILTER (WHERE status = 'activa'), 0))
          FROM public.books_giftcards WHERE shop_profile_id = p.o)
      ) AS out FROM p`;
    return row.out;
  }
}
