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
import { HotelPublicService } from './hotel-public.service.js';
import { HotelRooms, HotelServices } from './hotel.tables.js';

const hotelParam = z.uuid();
const str = z.string().nullish();
const int = z.number().int().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const codeBody = z.object({ code: z.string().nullish() });
const identifierQuery = z.object({ identifier: z.string().optional() });
const datesQuery = z.object({
  checkIn: z.iso.date().optional(),
  checkOut: z.iso.date().optional(),
});
const clubSchema = z.object({ name: str, email: str, phone: str });
const bookingSchema = z.object({
  roomId: z.uuid(),
  checkIn: z.iso.date().nullish(),
  checkOut: z.iso.date().nullish(),
  adults: int,
  children: int,
  roomsCount: int,
  name: str,
  phone: str,
  email: str,
  services: z.unknown().optional(),
  requests: str,
  arrivalTime: str,
  memberCode: str,
  sourceCampaign: str,
});

/** Plantilla pública del hotel. */
@ClientsAuth()
@Public()
@Controller('clients/hotel/:hotelId')
export class HotelPublicController {
  constructor(
    private readonly hotel: HotelPublicService,
    private readonly rooms: HotelRooms,
    private readonly services: HotelServices,
  ) {}

  /** Habitaciones disponibles (hotel_rooms_public_read). */
  @Get('rooms')
  availableRooms(@Param('hotelId', { schema: hotelParam }) id: string) {
    return this.rooms.listAvailable(id);
  }

  /** Servicios disponibles (hotel_services_public_read). */
  @Get('services')
  availableServices(@Param('hotelId', { schema: hotelParam }) id: string) {
    return this.services.listAvailable(id);
  }

  /** get_hotel_availability */
  @Get('availability')
  availability(
    @Param('hotelId', { schema: hotelParam }) id: string,
    @Query({ schema: datesQuery }) q: z.infer<typeof datesQuery>,
  ) {
    return this.hotel.availability(id, q.checkIn, q.checkOut);
  }

  /** place_hotel_booking */
  @Post('bookings')
  @HttpCode(200)
  place(
    @Param('hotelId', { schema: hotelParam }) id: string,
    @Body({ schema: bookingSchema }) body: z.infer<typeof bookingSchema>,
  ) {
    return this.hotel.place(id, body);
  }

  /** get_hotel_booking_status */
  @Get('bookings/status')
  status(
    @Param('hotelId', { schema: hotelParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.hotel.bookingStatus(id, q.code);
  }

  /** cancel_hotel_booking */
  @Post('bookings/cancel')
  @HttpCode(200)
  cancel(
    @Param('hotelId', { schema: hotelParam }) id: string,
    @Body({ schema: codeBody }) body: z.infer<typeof codeBody>,
  ) {
    return this.hotel.cancel(id, body.code);
  }

  /** get_hotel_member */
  @Get('members')
  member(
    @Param('hotelId', { schema: hotelParam }) id: string,
    @Query({ schema: identifierQuery }) q: z.infer<typeof identifierQuery>,
  ) {
    return this.hotel.member(id, q.identifier);
  }

  /** join_hotel_club */
  @Post('club')
  @HttpCode(200)
  join(
    @Param('hotelId', { schema: hotelParam }) id: string,
    @Body({ schema: clubSchema }) body: z.infer<typeof clubSchema>,
  ) {
    return this.hotel.joinClub(id, body.name, body.email, body.phone);
  }
}
