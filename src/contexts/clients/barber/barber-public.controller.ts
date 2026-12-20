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
import { BarberPublicService } from './barber-public.service.js';
import { BarberStaffMembers } from './barber.tables.js';

const barberParam = z.uuid();
const str = z.string().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const identifierQuery = z.object({ identifier: z.string().optional() });
const availabilityQuery = z.object({ staffId: z.uuid(), date: z.iso.date() });
const clubSchema = z.object({ name: str, email: z.string(), phone: str });
const reservationSchema = z.object({
  staffId: z.uuid().nullish(),
  service: str,
  name: str,
  phone: str,
  email: str,
  date: z.iso.date().nullish(),
  time: str,
  notes: str,
  memberCode: str,
});

/** Plantilla pública de barbería. */
@ClientsAuth()
@Public()
@Controller('clients/barber/:barberId')
export class BarberPublicController {
  constructor(
    private readonly barber: BarberPublicService,
    private readonly staff: BarberStaffMembers,
  ) {}

  /** get_barber_member */
  @Get('members')
  member(
    @Param('barberId', { schema: barberParam }) id: string,
    @Query({ schema: identifierQuery }) q: z.infer<typeof identifierQuery>,
  ) {
    return this.barber.member(id, q.identifier);
  }

  /** join_barber_club */
  @Post('club')
  @HttpCode(200)
  join(
    @Param('barberId', { schema: barberParam }) id: string,
    @Body({ schema: clubSchema }) body: z.infer<typeof clubSchema>,
  ) {
    return this.barber.joinClub(id, body.name, body.email, body.phone);
  }

  /** Barberos activos (lectura pública de barber_staff). */
  @Get('staff')
  activeStaff(@Param('barberId', { schema: barberParam }) id: string) {
    return this.staff.listActive(id);
  }

  /** get_barber_staff_availability */
  @Get('reservations/availability')
  availability(
    @Param('barberId', { schema: barberParam }) id: string,
    @Query({ schema: availabilityQuery }) q: z.infer<typeof availabilityQuery>,
  ) {
    return this.barber.staffAvailability(id, q.staffId, q.date);
  }

  /** place_barber_reservation */
  @Post('reservations')
  @HttpCode(200)
  place(
    @Param('barberId', { schema: barberParam }) id: string,
    @Body({ schema: reservationSchema })
    body: z.infer<typeof reservationSchema>,
  ) {
    return this.barber.placeReservation(id, body);
  }

  /** get_barber_reservation_status */
  @Get('reservations/status')
  status(
    @Param('barberId', { schema: barberParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.barber.reservationStatus(id, q.code);
  }
}
