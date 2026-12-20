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
import { EcomPublicService } from './ecom-public.service.js';
import { EcomStaffMembers } from './ecom.tables.js';

const sellerParam = z.uuid();
const str = z.string().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const queryQuery = z.object({ query: z.string().optional() });
const availabilityQuery = z.object({ staffId: z.uuid(), date: z.iso.date() });
const orderSchema = z.object({
  customerName: str,
  customerPhone: str,
  items: z.unknown().optional(),
  totalPrice: z.number().nullish(),
  city: str,
  notes: str,
  customerEmail: str,
  channel: str,
  memberCode: str,
  orderType: str,
  deliveryAddress: str,
});
const paymentSchema = z.object({
  code: z.string(),
  status: z.string().default('comprobante'),
});
const clubSchema = z.object({ name: str, email: str, phone: str });
const appointmentSchema = z.object({
  staffId: z.uuid().nullish(),
  name: str,
  phone: str,
  email: str,
  date: z.iso.date().nullish(),
  time: str,
  items: z.unknown().optional(),
  notes: str,
  memberCode: str,
  form: z.unknown().optional(),
});

/** Tienda pública (plantilla ecom). */
@ClientsAuth()
@Public()
@Controller('clients/ecom/:sellerId')
export class EcomPublicController {
  constructor(
    private readonly ecom: EcomPublicService,
    private readonly staff: EcomStaffMembers,
  ) {}

  /** place_ecom_order → { id } */
  @Post('orders')
  async placeOrder(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Body({ schema: orderSchema }) body: z.infer<typeof orderSchema>,
  ) {
    return { id: await this.ecom.placeOrder(id, body) };
  }

  /** get_ecom_order_status */
  @Get('orders/status')
  orderStatus(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.ecom.orderStatus(id, q.code);
  }

  /** notify_ecom_payment */
  @Post('orders/payment-notice')
  @HttpCode(204)
  async payment(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Body({ schema: paymentSchema }) body: z.infer<typeof paymentSchema>,
  ) {
    await this.ecom.notifyPayment(id, body.code, body.status);
  }

  /** get_ecom_member → [fila] o [] */
  @Get('members')
  member(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Query({ schema: queryQuery }) q: z.infer<typeof queryQuery>,
  ) {
    return this.ecom.member(id, q.query);
  }

  /** join_ecom_club → { member_code } */
  @Post('club')
  @HttpCode(200)
  async join(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Body({ schema: clubSchema }) body: z.infer<typeof clubSchema>,
  ) {
    return {
      member_code: await this.ecom.joinClub(
        id,
        body.name,
        body.email,
        body.phone,
      ),
    };
  }

  /** Equipo activo (lectura pública de ecom_staff). */
  @Get('staff')
  activeStaff(@Param('sellerId', { schema: sellerParam }) id: string) {
    return this.staff.listActive(id);
  }

  /** get_ecom_staff_availability */
  @Get('appointments/availability')
  availability(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Query({ schema: availabilityQuery }) q: z.infer<typeof availabilityQuery>,
  ) {
    return this.ecom.staffAvailability(id, q.staffId, q.date);
  }

  /** place_ecom_appointment */
  @Post('appointments')
  @HttpCode(200)
  placeAppointment(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Body({ schema: appointmentSchema })
    body: z.infer<typeof appointmentSchema>,
  ) {
    return this.ecom.placeAppointment(id, body);
  }

  /** get_ecom_appointment_status */
  @Get('appointments/status')
  appointmentStatus(
    @Param('sellerId', { schema: sellerParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.ecom.appointmentStatus(id, q.code);
  }
}
