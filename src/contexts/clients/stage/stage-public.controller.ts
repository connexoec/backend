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
import { StagePublicService } from './stage-public.service.js';
import { StageClasses } from './stage.tables.js';

const stageParam = z.uuid();
const str = z.string().nullish();
const codeQuery = z.object({ code: z.string().optional() });
const codeBody = z.object({ code: z.string().nullish() });
const rangeQuery = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const fanSchema = z.object({
  name: str,
  email: str,
  phone: str,
  sourceCampaign: str,
});
const bookSchema = z.object({
  classId: z.uuid(),
  date: z.iso.date().nullish(),
  name: str,
  phone: str,
  email: str,
  notes: str,
});

/** Plantilla pública de artistas/academias (stage). */
@ClientsAuth()
@Public()
@Controller('clients/stage/:stageId')
export class StagePublicController {
  constructor(
    private readonly stage: StagePublicService,
    private readonly classes: StageClasses,
  ) {}

  /** join_stage_fanbase → { id } */
  @Post('fans')
  async join(
    @Param('stageId', { schema: stageParam }) id: string,
    @Body({ schema: fanSchema }) body: z.infer<typeof fanSchema>,
  ) {
    return { id: await this.stage.joinFanbase(id, body) };
  }

  /** Clases activas (stage_classes_public_read). */
  @Get('classes')
  activeClasses(@Param('stageId', { schema: stageParam }) id: string) {
    return this.classes.listActive(id);
  }

  /** get_stage_class_availability */
  @Get('classes/availability')
  availability(
    @Param('stageId', { schema: stageParam }) id: string,
    @Query({ schema: rangeQuery }) q: z.infer<typeof rangeQuery>,
  ) {
    return this.stage.availability(id, q.from, q.to);
  }

  /** book_stage_class */
  @Post('bookings')
  @HttpCode(200)
  book(
    @Param('stageId', { schema: stageParam }) id: string,
    @Body({ schema: bookSchema }) body: z.infer<typeof bookSchema>,
  ) {
    return this.stage.book(id, body);
  }

  /** get_stage_booking_status */
  @Get('bookings/status')
  status(
    @Param('stageId', { schema: stageParam }) id: string,
    @Query({ schema: codeQuery }) q: z.infer<typeof codeQuery>,
  ) {
    return this.stage.bookingStatus(id, q.code);
  }

  /** cancel_stage_booking */
  @Post('bookings/cancel')
  @HttpCode(200)
  cancel(
    @Param('stageId', { schema: stageParam }) id: string,
    @Body({ schema: codeBody }) body: z.infer<typeof codeBody>,
  ) {
    return this.stage.cancel(id, body.code);
  }
}
