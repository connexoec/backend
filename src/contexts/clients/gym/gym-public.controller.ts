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
import { GymPublicService } from './gym-public.service.js';
import { GymClasses, GymCoaches, GymPlans } from './gym.tables.js';

const gymParam = z.uuid();
const str = z.string().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const codeBody = z.object({ code: z.string().nullish() });
const identifierQuery = z.object({ identifier: z.string().optional() });
const rangeQuery = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const requestSchema = z.object({
  requestType: str,
  name: str,
  phone: str,
  email: str,
  planId: z.uuid().nullish(),
  preferredDate: str,
  goal: str,
  notes: str,
  memberCode: str,
  sourceCampaign: str,
});
const bookSchema = z.object({
  classId: z.uuid(),
  date: z.iso.date().nullish(),
  name: str,
  phone: str,
  email: str,
  memberCode: str,
  notes: str,
});

/** Plantilla pública del gimnasio. */
@ClientsAuth()
@Public()
@Controller('clients/gym/:gymId')
export class GymPublicController {
  constructor(
    private readonly gym: GymPublicService,
    private readonly plans: GymPlans,
    private readonly classes: GymClasses,
    private readonly coaches: GymCoaches,
  ) {}

  /** Planes disponibles (gym_plans_public_read). */
  @Get('plans')
  availablePlans(@Param('gymId', { schema: gymParam }) id: string) {
    return this.plans.listAvailable(id);
  }

  /** Clases activas (gym_classes_public_read). */
  @Get('classes')
  activeClasses(@Param('gymId', { schema: gymParam }) id: string) {
    return this.classes.listActive(id);
  }

  /** Entrenadores activos (gym_coaches_public_read). */
  @Get('coaches')
  activeCoaches(@Param('gymId', { schema: gymParam }) id: string) {
    return this.coaches.listActive(id);
  }

  /** get_gym_class_availability */
  @Get('classes/availability')
  availability(
    @Param('gymId', { schema: gymParam }) id: string,
    @Query({ schema: rangeQuery }) q: z.infer<typeof rangeQuery>,
  ) {
    return this.gym.availability(id, q.from, q.to);
  }

  /** place_gym_request */
  @Post('requests')
  @HttpCode(200)
  placeRequest(
    @Param('gymId', { schema: gymParam }) id: string,
    @Body({ schema: requestSchema }) body: z.infer<typeof requestSchema>,
  ) {
    return this.gym.placeRequest(id, body);
  }

  /** get_gym_request_status */
  @Get('requests/status')
  requestStatus(
    @Param('gymId', { schema: gymParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.gym.requestStatus(id, q.code);
  }

  /** get_gym_member */
  @Get('members')
  member(
    @Param('gymId', { schema: gymParam }) id: string,
    @Query({ schema: identifierQuery }) q: z.infer<typeof identifierQuery>,
  ) {
    return this.gym.member(id, q.identifier);
  }

  /** book_gym_class */
  @Post('bookings')
  @HttpCode(200)
  book(
    @Param('gymId', { schema: gymParam }) id: string,
    @Body({ schema: bookSchema }) body: z.infer<typeof bookSchema>,
  ) {
    return this.gym.book(id, body);
  }

  /** get_gym_booking_status */
  @Get('bookings/status')
  bookingStatus(
    @Param('gymId', { schema: gymParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.gym.bookingStatus(id, q.code);
  }

  /** cancel_gym_booking */
  @Post('bookings/cancel')
  @HttpCode(200)
  cancel(
    @Param('gymId', { schema: gymParam }) id: string,
    @Body({ schema: codeBody }) body: z.infer<typeof codeBody>,
  ) {
    return this.gym.cancel(id, body.code);
  }
}
