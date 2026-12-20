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
import { GastroPublicService } from './gastro-public.service.js';

const restaurantParam = z.uuid();
const str = z.string().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const memberQuery = z.object({ identifier: z.string().optional() });

const orderSchema = z.object({
  items: z.unknown().optional(),
  totalPrice: z.number().nullish(),
  orderType: str,
  mesaNumber: str,
  customerName: str,
  customerPhone: str,
  deliveryAddress: str,
  notes: str,
  memberCode: str,
});
const reservationSchema = z.object({
  name: str,
  phone: str,
  email: str,
  partySize: z.number().int().nullish(),
  date: z.iso.date(),
  time: z.string(),
  notes: str,
  memberCode: str,
  items: z.unknown().optional(),
});
const paymentSchema = z.object({ code: z.string() });
const invoiceSchema = z.object({
  code: z.string(),
  name: str,
  taxId: str,
  email: str,
  address: str,
  fullName: str,
  phone: str,
});
const clubSchema = z.object({ name: str, email: str, phone: str });

/** Plantilla pública de gastro (también la usan medical y petcare). */
@ClientsAuth()
@Public()
@Controller('clients/gastro/:restaurantId')
export class GastroPublicController {
  constructor(private readonly gastro: GastroPublicService) {}

  /** place_gastro_order */
  @Post('orders')
  placeOrder(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Body({ schema: orderSchema }) body: z.infer<typeof orderSchema>,
  ) {
    return this.gastro.placeOrder(id, body);
  }

  /** get_order_status */
  @Get('orders/status')
  orderStatus(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.gastro.orderStatus(id, q.code);
  }

  /** notify_gastro_payment */
  @Post('orders/payment-notice')
  @HttpCode(200)
  paymentNotice(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Body({ schema: paymentSchema }) body: z.infer<typeof paymentSchema>,
  ) {
    return this.gastro.notifyPayment(id, body.code);
  }

  /** submit_gastro_invoice */
  @Post('orders/invoice')
  @HttpCode(200)
  invoice(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Body({ schema: invoiceSchema }) body: z.infer<typeof invoiceSchema>,
  ) {
    return this.gastro.submitInvoice(id, body);
  }

  /** place_gastro_reservation */
  @Post('reservations')
  placeReservation(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Body({ schema: reservationSchema })
    body: z.infer<typeof reservationSchema>,
  ) {
    return this.gastro.placeReservation(id, body);
  }

  /** get_gastro_reservation_status */
  @Get('reservations/status')
  reservationStatus(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.gastro.reservationStatus(id, q.code);
  }

  /** get_gastro_menu_availability */
  @Get('menu/availability')
  availability(@Param('restaurantId', { schema: restaurantParam }) id: string) {
    return this.gastro.menuAvailability(id);
  }

  /** get_gastro_member */
  @Get('members')
  member(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Query({ schema: memberQuery }) q: z.infer<typeof memberQuery>,
  ) {
    return this.gastro.member(id, q.identifier);
  }

  /** join_gastro_club */
  @Post('club')
  @HttpCode(200)
  join(
    @Param('restaurantId', { schema: restaurantParam }) id: string,
    @Body({ schema: clubSchema }) body: z.infer<typeof clubSchema>,
  ) {
    return this.gastro.joinClub(id, body.name, body.email, body.phone);
  }
}
