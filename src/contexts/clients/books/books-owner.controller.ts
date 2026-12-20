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
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { BooksOwnerService } from './books-owner.service.js';

const idParam = z.uuid();
const redeemSchema = z.object({
  code: z.string().nullish(),
  amount: z.number().nullish(),
  note: z.string().nullish(),
});
const daysQuery = z.object({ days: z.coerce.number().int().optional() });

/** Acciones del panel de la librería. */
@ClientsAuth()
@Controller('clients/books')
export class BooksOwnerController {
  constructor(private readonly books: BooksOwnerService) {}

  /** books_activate_giftcard */
  @Post('giftcards/:id/activate')
  @HttpCode(200)
  activate(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    return this.books.activateGiftcard(u.sub, id);
  }

  /** books_redeem_giftcard */
  @Post('giftcards/redeem')
  @HttpCode(200)
  redeem(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: redeemSchema }) body: z.infer<typeof redeemSchema>,
  ) {
    return this.books.redeemGiftcard(u.sub, body.code, body.amount, body.note);
  }

  /** get_books_insights */
  @Get('insights')
  insights(
    @CurrentUser() u: ClientsPrincipal,
    @Query({ schema: daysQuery }) q: z.infer<typeof daysQuery>,
  ) {
    return this.books.insights(u.sub, q.days);
  }
}
