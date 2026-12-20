import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma-clients/client.js';
import { equalsIgnoreCase } from '../../../core/database/equals-ignore-case.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { formatDateOnly } from '../../../core/http/date-only-fields.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import {
  BusinessProfileService,
  type BusinessSettings,
  settingText,
} from '../shared/business-profile.service.js';
import {
  clamp,
  clip,
  intSetting,
  localNow,
  validTimeZone,
} from '../shared/business-time.js';
import { blankToNull, uniqueCode } from '../shared/codes.js';
import {
  BooksEventRsvps,
  BooksGiftcards,
  BooksOrders,
  BooksReaders,
  BooksRequests,
  BooksWaitlistEntries,
} from './books.tables.js';

const HOUR = 3_600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const D = (v: number | string | Prisma.Decimal) => new Prisma.Decimal(v);
const round2 = (d: Prisma.Decimal) =>
  d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const ACTIVE_RSVP = ['confirmada', 'asistio'];

/** `NULLIF(x, '')::numeric` de la configuración (o null). */
function numSetting(value: unknown): Prisma.Decimal | null {
  if (typeof value === 'number') return D(value);
  if (typeof value === 'string' && value !== '') return D(value);
  return null;
}

/** `NULLIF(x, '')::int` (o null). */
function holdDays(settings: BusinessSettings): number | null {
  const v = settings.holdDays;
  if (v === undefined || v === null || v === '') return null;
  return Math.trunc(Number(v));
}

export interface BooksOrderInput {
  items?: unknown;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  deliveryType?: string | null;
  address?: string | null;
  giftWrap?: boolean | null;
  giftMessage?: string | null;
  notes?: string | null;
  memberCode?: string | null;
  listName?: string | null;
  sourceCampaign?: string | null;
}

export interface BooksRequestInput {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  title?: string | null;
  author?: string | null;
  isbn?: string | null;
  qty?: number | null;
  notes?: string | null;
  memberCode?: string | null;
}

export interface GiftcardInput {
  amount?: number | null;
  buyerName?: string | null;
  buyerPhone?: string | null;
  buyerEmail?: string | null;
  recipientName?: string | null;
  message?: string | null;
}

export interface RsvpInput {
  eventId: string;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  seats?: number | null;
  memberCode?: string | null;
}

type Tx = Prisma.TransactionClient | ClientsPrismaService;

/** Port de las RPC públicas de la librería. */
@Injectable()
export class BooksPublicService {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly profiles: BusinessProfileService,
    private readonly orders: BooksOrders,
    private readonly readers: BooksReaders,
    private readonly requests: BooksRequests,
    private readonly giftcards: BooksGiftcards,
    private readonly rsvps: BooksEventRsvps,
    private readonly waitlist: BooksWaitlistEntries,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async today(shopId: string) {
    const settings = await this.profiles.settings(shopId, 'books_settings');
    return localNow(this.clock.now(), validTimeZone(settings.timezone)).date;
  }

  private shopExists(shopId: string) {
    return this.db.authUser.count({ where: { id: shopId } }).then((n) => n > 0);
  }

  private hourAgo() {
    return new Date(this.clock.now().getTime() - HOUR);
  }

  /** place_books_order */
  async placeOrder(shopId: string, input: BooksOrderInput) {
    if (!(await this.shopExists(shopId)))
      return { ok: false, error: 'shop_not_found' };
    const [tier, settings] = await Promise.all([
      this.profiles.tier(shopId),
      this.profiles.settings(shopId, 'books_settings'),
    ]);
    if (settingText(settings.ordersEnabled) === 'false')
      return { ok: false, error: 'orders_unavailable' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    if (!Array.isArray(input.items) || input.items.length === 0)
      return { ok: false, error: 'empty_order' };

    const deliveryType = input.deliveryType === 'envio' ? 'envio' : 'retiro';
    const address = blankToNull(input.address);
    if (
      deliveryType === 'retiro' &&
      settingText(settings.pickupEnabled) === 'false'
    ) {
      return { ok: false, error: 'pickup_unavailable' };
    }
    if (deliveryType === 'envio') {
      if ((settingText(settings.deliveryEnabled) ?? 'false') !== 'true')
        return { ok: false, error: 'delivery_unavailable' };
      if (!address) return { ok: false, error: 'address_required' };
    }
    const recent = {
      shop_profile_id: shopId,
      created_at: { gt: this.hourAgo() },
    };
    const contact = [
      ...(phone ? [{ customer_phone: phone }] : []),
      ...(email ? [{ customer_email: equalsIgnoreCase(email) }] : []),
    ];
    if (
      (await this.db.booksOrder.count({ where: recent })) >= 200 ||
      (await this.db.booksOrder.count({ where: { ...recent, OR: contact } })) >=
        8
    ) {
      return { ok: false, error: 'too_many' };
    }

    const codeIn = blankToNull(input.memberCode)?.toUpperCase() ?? null;
    let discountPct = D(0);
    if (codeIn) {
      if (tier === 'conecta') return { ok: false, error: 'member_not_found' };
      const reader = await this.db.booksReader.findFirst({
        where: {
          shop_profile_id: shopId,
          member_code: equalsIgnoreCase(codeIn),
        },
      });
      if (!reader) return { ok: false, error: 'member_not_found' };
      discountPct = Prisma.Decimal.min(
        Prisma.Decimal.max(reader.discount_percent, 0),
        100,
      );
    }

    // Agrupa por id (uuid válido), suma cantidades y acota a 1..20, ordenado por id.
    const grouped = new Map<string, number>();
    for (const raw of input.items as Record<string, unknown>[]) {
      const id = typeof raw?.id === 'string' ? raw.id.toLowerCase() : '';
      if (!UUID.test(id)) continue;
      grouped.set(id, (grouped.get(id) ?? 0) + intSetting(raw.qty, 1));
    }
    const wanted = [...grouped.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([id, qty]) => ({ id, qty: clamp(qty, 1, 20) }));
    if (wanted.length > 40) return { ok: false, error: 'too_many_items' };
    if (wanted.length === 0) return { ok: false, error: 'empty_order' };

    return this.db.$transaction(async (tx) => {
      const lines: Prisma.InputJsonObject[] = [];
      let subtotal = D(0);
      let units = 0;
      const tracked: { id: string; qty: number }[] = [];
      for (const w of wanted) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${w.id}, 11))`;
        const [t] = await tx.$queryRaw<
          {
            id: string;
            title: string;
            author: string | null;
            cover_url: string | null;
            price: Prisma.Decimal;
            stock: number | null;
          }[]
        >`SELECT id, title, author, cover_url, price, stock FROM public.books_titles
           WHERE id = ${w.id}::uuid AND shop_profile_id = ${shopId}::uuid AND is_available FOR UPDATE`;
        if (!t) return { ok: false, error: 'title_unavailable' };
        if (t.stock !== null && t.stock < w.qty) {
          return {
            ok: false,
            error: 'out_of_stock',
            title: t.title,
            available: t.stock,
          };
        }
        const lineTotal = round2(D(t.price).times(w.qty));
        lines.push({
          title_id: t.id,
          title: t.title,
          author: t.author,
          cover: t.cover_url,
          qty: w.qty,
          unit_price: D(t.price).toNumber(),
          total: lineTotal.toNumber(),
          tracked: t.stock !== null,
        });
        subtotal = subtotal.plus(lineTotal);
        units += w.qty;
        if (t.stock !== null) tracked.push(w);
      }

      const discountAmount = round2(subtotal.times(discountPct).dividedBy(100));
      let deliveryFee = D(0);
      if (deliveryType === 'envio') {
        deliveryFee = Prisma.Decimal.max(
          numSetting(settings.deliveryFee) ?? D(0),
          0,
        );
        const free = numSetting(settings.freeShippingFrom) ?? D(0);
        if (free.gt(0) && subtotal.minus(discountAmount).gte(free))
          deliveryFee = D(0);
      }
      const giftWrap = input.giftWrap === true && tier !== 'conecta';
      const wrapFee = giftWrap
        ? Prisma.Decimal.max(numSetting(settings.giftWrapFee) ?? D(0), 0)
        : D(0);
      const total = subtotal
        .minus(discountAmount)
        .plus(deliveryFee)
        .plus(wrapFee);

      for (const t of tracked) {
        await tx.booksTitle.updateMany({
          where: { id: t.id, shop_profile_id: shopId },
          data: { stock: { decrement: t.qty } },
        });
      }
      const member =
        codeIn ??
        (tier !== 'conecta'
          ? await this.upsertReader(tx, shopId, name, email, phone, 'pedido')
          : null);
      const code = await uniqueCode(
        async (c) =>
          (await tx.booksOrder.count({
            where: { shop_profile_id: shopId, tracking_code: c },
          })) > 0,
        6,
      );
      const row = await tx.booksOrder.create({
        data: {
          shop_profile_id: shopId,
          tracking_code: code,
          customer_name: name.slice(0, 120),
          customer_phone: clip(phone, 40),
          customer_email: clip(email, 160),
          delivery_type: deliveryType,
          delivery_address: clip(address, 300),
          items: lines,
          items_count: units,
          subtotal,
          discount_percent: discountPct,
          discount_amount: discountAmount,
          delivery_fee: deliveryFee,
          gift_wrap: giftWrap,
          gift_wrap_fee: wrapFee,
          gift_message: giftWrap
            ? clip(blankToNull(input.giftMessage), 400)
            : null,
          total,
          notes: clip(blankToNull(input.notes), 1000),
          member_code: member,
          list_name: clip(blankToNull(input.listName), 120),
          source_campaign: clip(blankToNull(input.sourceCampaign), 80),
        },
      });
      await this.orders.created(row);
      return {
        ok: true,
        id: row.id,
        tracking_code: code,
        delivery_type: deliveryType,
        items_count: units,
        subtotal: subtotal.toNumber(),
        discount_amount: discountAmount.toNumber(),
        delivery_fee: deliveryFee.toNumber(),
        gift_wrap_fee: wrapFee.toNumber(),
        total: total.toNumber(),
        member_code: tier === 'conecta' ? null : member,
        hold_days: holdDays(settings),
      };
    });
  }

  /** _books_upsert_reader → código L-XXXX (o el existente). */
  private async upsertReader(
    tx: Tx,
    shopId: string,
    name: string | null,
    email: string | null,
    phone: string | null,
    source: string,
  ): Promise<string> {
    const [found] = await tx.$queryRaw<{ id: string; member_code: string }[]>`
      SELECT id, member_code FROM public.books_readers
       WHERE shop_profile_id = ${shopId}::uuid
         AND ((${phone}::text IS NOT NULL AND phone = ${phone}) OR (${email}::text IS NOT NULL AND lower(email) = ${email}))
       ORDER BY created_at LIMIT 1`;
    if (!found) {
      const code = await uniqueCode(
        async (c) =>
          (await tx.booksReader.count({
            where: { shop_profile_id: shopId, member_code: c },
          })) > 0,
        4,
        'L-',
      );
      const row = await tx.booksReader.create({
        data: {
          shop_profile_id: shopId,
          name,
          email,
          phone,
          member_code: code,
          source,
        },
      });
      await this.readers.created(row);
      return code;
    }
    const old = await tx.booksReader.findUniqueOrThrow({
      where: { id: found.id },
    });
    const row = await tx.booksReader.update({
      where: { id: found.id },
      data: {
        name: old.name ?? name,
        email: old.email ?? email,
        phone: old.phone ?? phone,
      },
    });
    await this.readers.emit('UPDATE', row, old);
    return found.member_code;
  }

  private async validMember(shopId: string, raw: string | null | undefined) {
    const code = blankToNull(raw)?.toUpperCase() ?? null;
    if (!code) return null;
    const exists = await this.db.booksReader.count({
      where: { shop_profile_id: shopId, member_code: equalsIgnoreCase(code) },
    });
    return exists ? code : null;
  }

  /** place_books_request */
  async placeRequest(shopId: string, input: BooksRequestInput) {
    if (!(await this.shopExists(shopId)))
      return { ok: false, error: 'shop_not_found' };
    if ((await this.profiles.tier(shopId)) === 'conecta')
      return { ok: false, error: 'requests_unavailable' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    const title = blankToNull(input.title);
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    if (!title) return { ok: false, error: 'title_required' };
    if (
      (await this.db.booksRequest.count({
        where: { shop_profile_id: shopId, created_at: { gt: this.hourAgo() } },
      })) >= 40
    ) {
      return { ok: false, error: 'too_many' };
    }
    const member = await this.validMember(shopId, input.memberCode);
    const code = await uniqueCode(
      async (c) =>
        (await this.db.booksRequest.count({
          where: { shop_profile_id: shopId, tracking_code: c },
        })) > 0,
      5,
      'E-',
    );
    const row = await this.db.booksRequest.create({
      data: {
        shop_profile_id: shopId,
        tracking_code: code,
        customer_name: name.slice(0, 120),
        customer_phone: clip(phone, 40),
        customer_email: clip(email, 160),
        title_wanted: title.slice(0, 300),
        author: clip(blankToNull(input.author), 200),
        isbn: clip(blankToNull(input.isbn), 30),
        qty: clamp(input.qty ?? 1, 1, 50),
        notes: clip(blankToNull(input.notes), 1000),
        member_code: member,
      },
    });
    await this.requests.created(row);
    return { ok: true, tracking_code: code };
  }

  /** request_books_giftcard */
  async requestGiftcard(shopId: string, input: GiftcardInput) {
    if (!(await this.shopExists(shopId)))
      return { ok: false, error: 'shop_not_found' };
    if ((await this.profiles.tier(shopId)) !== 'ultra')
      return { ok: false, error: 'giftcards_unavailable' };
    const name = blankToNull(input.buyerName);
    const phone = blankToNull(input.buyerPhone);
    const email = blankToNull(input.buyerEmail?.toLowerCase());
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    if (
      input.amount === null ||
      input.amount === undefined ||
      input.amount < 5 ||
      input.amount > 500
    ) {
      return { ok: false, error: 'bad_amount' };
    }
    if (
      (await this.db.booksGiftcard.count({
        where: { shop_profile_id: shopId, created_at: { gt: this.hourAgo() } },
      })) >= 20
    ) {
      return { ok: false, error: 'too_many' };
    }
    const amount = round2(D(input.amount));
    const code = await uniqueCode(
      async (c) =>
        (await this.db.booksGiftcard.count({
          where: { shop_profile_id: shopId, code: c },
        })) > 0,
      6,
      'G-',
    );
    const row = await this.db.booksGiftcard.create({
      data: {
        shop_profile_id: shopId,
        code,
        amount,
        balance: amount,
        buyer_name: name.slice(0, 120),
        buyer_phone: clip(phone, 40),
        buyer_email: clip(email, 160),
        recipient_name: clip(blankToNull(input.recipientName), 120),
        message: clip(blankToNull(input.message), 400),
      },
    });
    await this.giftcards.created(row);
    return { ok: true, code, amount: amount.toNumber() };
  }

  /** book_books_event */
  async bookEvent(shopId: string, input: RsvpInput) {
    if (!(await this.shopExists(shopId)))
      return { ok: false, error: 'shop_not_found' };
    if ((await this.profiles.tier(shopId)) !== 'ultra')
      return { ok: false, error: 'events_unavailable' };
    const name = blankToNull(input.name);
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    const seats = clamp(input.seats ?? 1, 1, 10);
    if (!name) return { ok: false, error: 'name_required' };
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    const today = await this.today(shopId);

    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.eventId}, 13))`;
      const ev = await tx.booksEvent.findFirst({
        where: {
          id: input.eventId,
          shop_profile_id: shopId,
          is_published: true,
        },
      });
      if (!ev) return { ok: false, error: 'event_unavailable' };
      if (formatDateOnly(ev.event_date) < today)
        return { ok: false, error: 'event_past' };
      if (
        (await tx.booksEventRsvp.count({
          where: {
            shop_profile_id: shopId,
            created_at: { gt: this.hourAgo() },
          },
        })) >= 120
      ) {
        return { ok: false, error: 'too_many' };
      }
      const active = { event_id: ev.id, status: { in: ACTIVE_RSVP } };
      const contact = [
        ...(phone ? [{ phone }] : []),
        ...(email ? [{ email: equalsIgnoreCase(email) }] : []),
      ];
      if (await tx.booksEventRsvp.count({ where: { ...active, OR: contact } }))
        return { ok: false, error: 'already_booked' };
      if (ev.capacity !== null) {
        const taken =
          (
            await tx.booksEventRsvp.aggregate({
              where: active,
              _sum: { seats: true },
            })
          )._sum.seats ?? 0;
        if (taken + seats > ev.capacity) {
          return {
            ok: false,
            error: 'event_full',
            seats_left: Math.max(ev.capacity - taken, 0),
          };
        }
      }
      const member = await this.validMember(shopId, input.memberCode);
      const total = round2(ev.price.times(seats));
      const code = await uniqueCode(
        async (c) =>
          (await tx.booksEventRsvp.count({
            where: { shop_profile_id: shopId, code: c },
          })) > 0,
        5,
        'R-',
      );
      const row = await tx.booksEventRsvp.create({
        data: {
          shop_profile_id: shopId,
          event_id: ev.id,
          code,
          name: name.slice(0, 120),
          phone: clip(phone, 40),
          email: clip(email, 160),
          seats,
          total,
          payment_status: total.gt(0) ? 'pendiente' : 'gratis',
          member_code: member,
        },
      });
      await this.rsvps.created(row);
      return {
        ok: true,
        code,
        seats,
        total: total.toNumber(),
        event_title: ev.title,
        event_date: formatDateOnly(ev.event_date),
        start_time: ev.start_time,
      };
    });
  }

  /** join_books_waitlist */
  async joinWaitlist(
    shopId: string,
    input: {
      titleId: string;
      name?: string | null;
      phone?: string | null;
      email?: string | null;
    },
  ) {
    if ((await this.profiles.tier(shopId)) === 'conecta')
      return { ok: false, error: 'waitlist_unavailable' };
    const phone = blankToNull(input.phone);
    const email = blankToNull(input.email?.toLowerCase());
    if (!phone && !email) return { ok: false, error: 'contact_required' };
    const title = await this.db.booksTitle.count({
      where: { id: input.titleId, shop_profile_id: shopId, is_available: true },
    });
    if (!title) return { ok: false, error: 'title_unavailable' };
    if (
      (await this.db.booksWaitlist.count({
        where: { shop_profile_id: shopId, created_at: { gt: this.hourAgo() } },
      })) >= 80
    ) {
      return { ok: false, error: 'too_many' };
    }
    // ON CONFLICT DO NOTHING (índice único de la lista de espera).
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      INSERT INTO public.books_waitlist (shop_profile_id, title_id, customer_name, customer_phone, customer_email)
      VALUES (${shopId}::uuid, ${input.titleId}::uuid, ${clip(blankToNull(input.name), 120)}, ${clip(phone, 40)}, ${clip(email, 160)})
      ON CONFLICT DO NOTHING RETURNING id`;
    for (const { id } of rows) {
      await this.waitlist.created(
        await this.db.booksWaitlist.findUniqueOrThrow({ where: { id } }),
      );
    }
    return { ok: true };
  }

  /** join_books_club */
  async joinClub(
    shopId: string,
    input: {
      name?: string | null;
      email?: string | null;
      phone?: string | null;
      interests?: string | null;
    },
  ) {
    if (!(await this.shopExists(shopId)))
      return { ok: false, error: 'shop_not_found' };
    if ((await this.profiles.tier(shopId)) === 'conecta')
      return { ok: false, error: 'club_unavailable' };
    const name = blankToNull(input.name);
    const email = blankToNull(input.email?.toLowerCase());
    const phone = blankToNull(input.phone);
    if (!name) return { ok: false, error: 'name_required' };
    if (!email && !phone) return { ok: false, error: 'contact_required' };
    const code = await this.upsertReader(
      this.db,
      shopId,
      name,
      email,
      phone,
      'club',
    );
    const interests = blankToNull(input.interests);
    if (interests) {
      await this.db.booksReader.updateMany({
        where: { shop_profile_id: shopId, member_code: code },
        data: { interests: interests.slice(0, 300) },
      });
    }
    const r = await this.db.booksReader.findFirst({
      where: { shop_profile_id: shopId, member_code: code },
    });
    return {
      ok: true,
      member_code: r?.member_code ?? null,
      name: r?.name ?? null,
      is_vip: r?.is_vip ?? null,
      discount_percent: r ? r.discount_percent.toNumber() : null,
      benefits: r?.benefits ?? null,
    };
  }

  /** get_books_member */
  async member(shopId: string, identifier: string | null | undefined) {
    const id = blankToNull(identifier);
    if (!id || (await this.profiles.tier(shopId)) === 'conecta')
      return { found: false };
    const [r] = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT member_code, name, is_vip, discount_percent, benefits, orders_count, total_spent, interests, phone, email
        FROM public.books_readers
       WHERE shop_profile_id = ${shopId}::uuid
         AND (upper(member_code) = upper(${id}) OR lower(email) = lower(${id}) OR phone = ${id})
       ORDER BY created_at LIMIT 1`;
    return r ? { found: true, ...r } : { found: false };
  }

  /** get_books_order_status */
  async orderStatus(shopId: string, code: string | null | undefined) {
    const settings = await this.profiles.settings(shopId, 'books_settings');
    const o = await this.db.booksOrder.findFirst({
      where: {
        shop_profile_id: shopId,
        tracking_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!o) return { found: false };
    const pickup = settings.pickupNote;
    return {
      found: true,
      kind: 'order',
      code: o.tracking_code,
      status: o.status,
      payment_status: o.payment_status,
      customer_name: o.customer_name,
      delivery_type: o.delivery_type,
      delivery_address: o.delivery_address,
      items: o.items,
      items_count: o.items_count,
      subtotal: o.subtotal.toNumber(),
      discount_amount: o.discount_amount.toNumber(),
      delivery_fee: o.delivery_fee.toNumber(),
      gift_wrap: o.gift_wrap,
      gift_wrap_fee: o.gift_wrap_fee.toNumber(),
      total: o.total.toNumber(),
      admin_note: o.admin_note,
      pickup_note:
        pickup === undefined || pickup === null
          ? null
          : typeof pickup === 'string'
            ? pickup
            : JSON.stringify(pickup),
      hold_days: holdDays(settings),
    };
  }

  /** get_books_request_status */
  async requestStatus(shopId: string, code: string | null | undefined) {
    const r = await this.db.booksRequest.findFirst({
      where: {
        shop_profile_id: shopId,
        tracking_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!r) return { found: false };
    return {
      found: true,
      kind: 'request',
      code: r.tracking_code,
      status: r.status,
      customer_name: r.customer_name,
      title_wanted: r.title_wanted,
      author: r.author,
      qty: r.qty,
      quoted_price: r.quoted_price?.toNumber() ?? null,
      eta_text: r.eta_text,
      admin_note: r.admin_note,
    };
  }

  /** get_books_rsvp_status */
  async rsvpStatus(shopId: string, code: string | null | undefined) {
    const r = await this.db.booksEventRsvp.findFirst({
      where: {
        shop_profile_id: shopId,
        code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!r) return { found: false };
    const e = await this.db.booksEvent.findUnique({
      where: { id: r.event_id },
    });
    return {
      found: true,
      kind: 'rsvp',
      code: r.code,
      status: r.status,
      name: r.name,
      seats: r.seats,
      total: r.total.toNumber(),
      payment_status: r.payment_status,
      event_title: e?.title ?? null,
      event_date: e ? formatDateOnly(e.event_date) : null,
      start_time: e?.start_time ?? null,
      end_time: e?.end_time ?? null,
      location: e?.location ?? null,
      host_name: e?.host_name ?? null,
    };
  }

  /** get_books_giftcard */
  async giftcard(shopId: string, code: string | null | undefined) {
    if ((await this.profiles.tier(shopId)) !== 'ultra') return { found: false };
    const g = await this.db.booksGiftcard.findFirst({
      where: {
        shop_profile_id: shopId,
        code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!g) return { found: false };
    return {
      found: true,
      kind: 'giftcard',
      code: g.code,
      status: g.status,
      amount: g.amount.toNumber(),
      balance: g.balance.toNumber(),
      recipient_name: g.recipient_name,
      message: g.message,
    };
  }

  /** cancel_books_order (el trigger devuelve el stock). */
  async cancelOrder(shopId: string, code: string | null | undefined) {
    const o = await this.db.booksOrder.findFirst({
      where: {
        shop_profile_id: shopId,
        tracking_code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!o) return { ok: false, error: 'not_found' };
    if (o.status !== 'recibido') return { ok: false, error: 'not_cancellable' };
    const data = await this.orders.applyEffects(o, { status: 'cancelado' });
    const updated = await this.db.booksOrder.update({
      where: { id: o.id },
      data,
    });
    await this.orders.emit('UPDATE', updated, o);
    return { ok: true };
  }

  /** cancel_books_rsvp */
  async cancelRsvp(shopId: string, code: string | null | undefined) {
    const r = await this.db.booksEventRsvp.findFirst({
      where: {
        shop_profile_id: shopId,
        code: equalsIgnoreCase((code ?? '').trim()),
      },
    });
    if (!r) return { ok: false, error: 'not_found' };
    if (r.status !== 'confirmada')
      return { ok: false, error: 'not_cancellable' };
    const updated = await this.db.booksEventRsvp.update({
      where: { id: r.id },
      data: { status: 'cancelada' },
    });
    await this.rsvps.emit('UPDATE', updated, r);
    return { ok: true };
  }
}
