import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import { BooksOwnerService } from './books-owner.service.js';
import { BooksPublicService } from './books-public.service.js';
import { BooksTitles } from './books.tables.js';

const shopParam = z.uuid();
const str = z.string().nullish();
const int = z.number().int().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const codeBody = z.object({ code: z.string().nullish() });
const identifierQuery = z.object({ identifier: z.string().optional() });
const pageQuery = z.object({
  offset: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});
const orderSchema = z.object({
  items: z.unknown().optional(),
  name: str,
  phone: str,
  email: str,
  deliveryType: str,
  address: str,
  giftWrap: z.boolean().nullish(),
  giftMessage: str,
  notes: str,
  memberCode: str,
  listName: str,
  sourceCampaign: str,
});
const requestSchema = z.object({
  name: str,
  phone: str,
  email: str,
  title: str,
  author: str,
  isbn: str,
  qty: int,
  notes: str,
  memberCode: str,
});
const giftcardSchema = z.object({
  amount: z.number().nullish(),
  buyerName: str,
  buyerPhone: str,
  buyerEmail: str,
  recipientName: str,
  message: str,
});
const rsvpSchema = z.object({
  eventId: z.uuid(),
  name: str,
  phone: str,
  email: str,
  seats: int,
  memberCode: str,
});
const waitlistSchema = z.object({
  titleId: z.uuid(),
  name: str,
  phone: str,
  email: str,
});
const clubSchema = z.object({
  name: str,
  email: str,
  phone: str,
  interests: str,
});

/** Plantilla pública de la librería. */
@ClientsAuth()
@Public()
@Controller('clients/books/:shopId')
export class BooksPublicController {
  constructor(
    private readonly books: BooksPublicService,
    private readonly owner: BooksOwnerService,
    private readonly titles: BooksTitles,
  ) {}

  /** Catálogo disponible, paginado como `.range()` (books_titles_public_read). */
  @Get('titles')
  catalog(
    @Param('shopId', { schema: shopParam }) id: string,
    @Query({ schema: pageQuery }) q: z.infer<typeof pageQuery>,
  ) {
    return this.titles.listAvailable(id, q.offset, q.limit);
  }

  /** get_books_events */
  @Get('events')
  events(@Param('shopId', { schema: shopParam }) id: string) {
    return this.owner.events(id);
  }

  /** get_books_lists */
  @Get('lists')
  lists(@Param('shopId', { schema: shopParam }) id: string) {
    return this.owner.lists(id);
  }

  /** place_books_order */
  @Post('orders')
  @HttpCode(200)
  order(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: orderSchema }) body: z.infer<typeof orderSchema>,
  ) {
    return this.books.placeOrder(id, body);
  }

  /** get_books_order_status */
  @Get('orders/status')
  orderStatus(
    @Param('shopId', { schema: shopParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.books.orderStatus(id, q.code);
  }

  /** cancel_books_order */
  @Post('orders/cancel')
  @HttpCode(200)
  cancelOrder(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: codeBody }) body: z.infer<typeof codeBody>,
  ) {
    return this.books.cancelOrder(id, body.code);
  }

  /** place_books_request */
  @Post('requests')
  @HttpCode(200)
  request(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: requestSchema }) body: z.infer<typeof requestSchema>,
  ) {
    return this.books.placeRequest(id, body);
  }

  /** get_books_request_status */
  @Get('requests/status')
  requestStatus(
    @Param('shopId', { schema: shopParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.books.requestStatus(id, q.code);
  }

  /** request_books_giftcard */
  @Post('giftcards')
  @HttpCode(200)
  giftcard(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: giftcardSchema }) body: z.infer<typeof giftcardSchema>,
  ) {
    return this.books.requestGiftcard(id, body);
  }

  /** get_books_giftcard */
  @Get('giftcards/status')
  giftcardStatus(
    @Param('shopId', { schema: shopParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.books.giftcard(id, q.code);
  }

  /** book_books_event */
  @Post('rsvps')
  @HttpCode(200)
  rsvp(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: rsvpSchema }) body: z.infer<typeof rsvpSchema>,
  ) {
    return this.books.bookEvent(id, body);
  }

  /** get_books_rsvp_status */
  @Get('rsvps/status')
  rsvpStatus(
    @Param('shopId', { schema: shopParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.books.rsvpStatus(id, q.code);
  }

  /** cancel_books_rsvp */
  @Post('rsvps/cancel')
  @HttpCode(200)
  cancelRsvp(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: codeBody }) body: z.infer<typeof codeBody>,
  ) {
    return this.books.cancelRsvp(id, body.code);
  }

  /** join_books_waitlist */
  @Post('waitlist')
  @HttpCode(200)
  waitlist(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: waitlistSchema }) body: z.infer<typeof waitlistSchema>,
  ) {
    return this.books.joinWaitlist(id, body);
  }

  /** join_books_club */
  @Post('club')
  @HttpCode(200)
  club(
    @Param('shopId', { schema: shopParam }) id: string,
    @Body({ schema: clubSchema }) body: z.infer<typeof clubSchema>,
  ) {
    return this.books.joinClub(id, body);
  }

  /** get_books_member */
  @Get('members')
  member(
    @Param('shopId', { schema: shopParam }) id: string,
    @Query({ schema: identifierQuery }) q: z.infer<typeof identifierQuery>,
  ) {
    return this.books.member(id, q.identifier);
  }
}
