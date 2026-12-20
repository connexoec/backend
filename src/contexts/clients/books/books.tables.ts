import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type BooksEvent,
  type BooksEventRsvp,
  type BooksGiftcard,
  type BooksList,
  type BooksOrder,
  type BooksReader,
  type BooksRequest,
  type BooksTitle,
  type BooksWaitlist,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';
import { triggerError } from '../shared/trigger-error.js';
import { money, orderLines } from './books-stock.js';

const OWNER = 'shop_profile_id';
type Values = Record<string, unknown>;

/** tg_books_title_guard: título recortado e ISBN solo con dígitos y X. */
function normalizeTitle(values: Values): Values {
  const out = { ...values };
  if (typeof out.title === 'string') out.title = out.title.trim().slice(0, 300);
  if (typeof out.isbn === 'string') {
    const isbn = out.isbn
      .replace(/[^0-9xX]/g, '')
      .toUpperCase()
      .slice(0, 20);
    out.isbn = isbn === '' ? null : isbn;
  }
  return out;
}

/** Catálogo. Lectura pública de los disponibles. Límite de títulos por plan. */
@Injectable()
export class BooksTitles extends OwnedCrud<BooksTitle> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly profiles: BusinessProfileService,
  ) {
    super(db.booksTitle, events, {
      table: 'books_titles',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksTitleScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  listAvailable(shopId: string, skip = 0, take = 1000) {
    return this.list(
      shopId,
      { is_available: true },
      { orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }], skip, take },
    );
  }

  protected override async beforeCreate(ownerId: string, values: Values) {
    const tier = await this.profiles.tier(ownerId);
    const limit = tier === 'ultra' ? null : tier === 'pro' ? 500 : 50;
    if (
      limit !== null &&
      (await this.db.booksTitle.count({
        where: { shop_profile_id: ownerId },
      })) >= limit
    ) {
      throw triggerError('catalog_limit', `Tu plan permite ${limit} títulos.`);
    }
    return normalizeTitle(values);
  }

  protected override beforeUpdate(_old: BooksTitle, changes: Values) {
    return Promise.resolve(normalizeTitle(changes));
  }
}

@Injectable()
export class BooksLists extends OwnedCrud<BooksList> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.booksList, events, {
      table: 'books_lists',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksListScalarFieldEnum),
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
    });
  }
}

@Injectable()
export class BooksEvents extends OwnedCrud<BooksEvent> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.booksEvent, events, {
      table: 'books_events',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksEventScalarFieldEnum),
      orderBy: [{ event_date: 'asc' }],
    });
  }
}

@Injectable()
export class BooksEventRsvps extends OwnedCrud<BooksEventRsvp> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.booksEventRsvp, events, {
      table: 'books_event_rsvps',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksEventRsvpScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_books_rsvps */
  protected override async afterCreate(row: BooksEventRsvp) {
    const event = await this.db.booksEvent.findUnique({
      where: { id: row.event_id },
      select: { title: true },
    });
    await this.notifications.notifyOwner(row.shop_profile_id, {
      type: 'reservation',
      title: 'Nueva reserva de evento 🎟️',
      body: `${row.name} · ${row.seats} asiento${row.seats === 1 ? '' : 's'} · ${event ? event.title.slice(0, 60) : 'Evento'}`,
      url: '?tab=books_events',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class BooksGiftcards extends OwnedCrud<BooksGiftcard> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.booksGiftcard, events, {
      table: 'books_giftcards',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksGiftcardScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_books_giftcards */
  protected override async afterCreate(row: BooksGiftcard) {
    await this.notifications.notifyOwner(row.shop_profile_id, {
      type: 'order',
      title: 'Tarjeta de regalo solicitada 🎁',
      body: `${row.buyer_name ?? 'Alguien'} pidió una tarjeta de $${money(row.amount)}`,
      url: '?tab=books_readers',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class BooksReaders extends OwnedCrud<BooksReader> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.booksReader, events, {
      table: 'books_readers',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksReaderScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }
}

@Injectable()
export class BooksRequests extends OwnedCrud<BooksRequest> {
  constructor(
    db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.booksRequest, events, {
      table: 'books_requests',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksRequestScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  /** tg_notify_books_requests */
  protected override async afterCreate(row: BooksRequest) {
    await this.notifications.notifyOwner(row.shop_profile_id, {
      type: 'lead',
      title: 'Nuevo encargo 🔎',
      body: `${row.customer_name} busca «${row.title_wanted.slice(0, 60)}»`,
      url: '?tab=books_requests',
      data: { id: row.id },
    });
  }
}

@Injectable()
export class BooksWaitlistEntries extends OwnedCrud<BooksWaitlist> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.booksWaitlist, events, {
      table: 'books_waitlist',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksWaitlistScalarFieldEnum),
      orderBy: [{ created_at: 'asc' }],
    });
  }
}

/**
 * Pedidos. Port de tg_books_order_effects (BEFORE UPDATE: stock y ventas al
 * cancelar o entregar), tg_books_order_delete (BEFORE DELETE: devuelve stock)
 * y tg_notify_books_orders.
 */
@Injectable()
export class BooksOrders extends OwnedCrud<BooksOrder> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
  ) {
    super(db.booksOrder, events, {
      table: 'books_orders',
      ownerColumn: OWNER,
      columns: Object.values(Prisma.BooksOrderScalarFieldEnum),
      orderBy: [{ created_at: 'desc' }],
    });
  }

  protected override beforeUpdate(old: BooksOrder, changes: Values) {
    return this.applyEffects(old, changes);
  }

  /** tg_books_order_effects: devuelve los cambios con los flags que fija el trigger. */
  async applyEffects(old: BooksOrder, changes: Values): Promise<Values> {
    const next = { ...old, ...changes } as BooksOrder;
    if (old.status === 'cancelado' && next.status !== 'cancelado')
      throw triggerError('order_cancelled_final');
    const lines = orderLines(next.items);
    const out = { ...changes };

    if (next.status === 'cancelado' && old.status !== 'cancelado') {
      if (!next.stock_restored) {
        await this.restoreStock(next.shop_profile_id, lines);
        out.stock_restored = true;
      }
      if (old.sales_counted) {
        for (const l of lines) {
          await this.db.$executeRaw`
            UPDATE public.books_titles SET sold_count = GREATEST(sold_count - ${l.qty}, 0)
             WHERE id = ${l.titleId}::uuid AND shop_profile_id = ${next.shop_profile_id}::uuid`;
        }
        if (next.member_code !== null) {
          await this.db.$executeRaw`
            UPDATE public.books_readers
               SET orders_count = GREATEST(orders_count - 1, 0), total_spent = GREATEST(total_spent - ${next.total}, 0)
             WHERE shop_profile_id = ${next.shop_profile_id}::uuid AND member_code = ${next.member_code}`;
        }
        out.sales_counted = false;
      }
    } else if (next.status === 'entregado' && !next.sales_counted) {
      for (const l of lines) {
        await this.db.booksTitle.updateMany({
          where: { id: l.titleId, shop_profile_id: next.shop_profile_id },
          data: { sold_count: { increment: l.qty } },
        });
      }
      if (next.member_code !== null) {
        await this.db.booksReader.updateMany({
          where: {
            shop_profile_id: next.shop_profile_id,
            member_code: next.member_code,
          },
          data: {
            orders_count: { increment: 1 },
            total_spent: { increment: next.total },
          },
        });
      }
      out.sales_counted = true;
    }
    return out;
  }

  /** tg_books_order_delete */
  protected override async beforeRemove(row: BooksOrder) {
    if (
      row.status !== 'cancelado' &&
      row.status !== 'entregado' &&
      !row.stock_restored
    ) {
      await this.restoreStock(row.shop_profile_id, orderLines(row.items));
    }
  }

  private async restoreStock(
    shopId: string,
    lines: { titleId: string; qty: number }[],
  ) {
    for (const l of lines) {
      await this.db.booksTitle.updateMany({
        where: { id: l.titleId, shop_profile_id: shopId, stock: { not: null } },
        data: { stock: { increment: l.qty } },
      });
    }
  }

  /** tg_notify_books_orders */
  protected override async afterCreate(row: BooksOrder) {
    await this.notifications.notifyOwner(row.shop_profile_id, {
      type: 'order',
      title: 'Nuevo pedido de libros 📚',
      body:
        `${row.customer_name} · ${row.items_count} libro${row.items_count === 1 ? '' : 's'}` +
        ` · $${money(row.total)}${row.delivery_type === 'envio' ? ' · envío' : ' · retiro'}`,
      url: '?tab=books_orders',
      data: { id: row.id },
    });
  }
}
