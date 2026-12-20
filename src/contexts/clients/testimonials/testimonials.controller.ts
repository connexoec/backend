import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { TestimonialsService } from './testimonials.service.js';

const submitSchema = z.object({
  ownerId: z.uuid(),
  quote: z.string().nullish(),
  author: z.string().nullish(),
  authorTitle: z.string().nullish(),
});

@ClientsAuth()
@Controller('clients/testimonials')
export class TestimonialsController {
  constructor(private readonly testimonials: TestimonialsService) {}

  /** Mis reseñas pendientes. */
  @Get('pending')
  list(@CurrentUser() user: ClientsPrincipal) {
    return this.testimonials.list(user.sub);
  }

  /** submit_testimonial (público) */
  @Public()
  @Post('submit')
  @HttpCode(200)
  submit(@Body({ schema: submitSchema }) body: z.infer<typeof submitSchema>) {
    return this.testimonials.submit(body);
  }

  /** `delete().eq('id', pendingId)` (al aprobar o rechazar) */
  @Delete('pending/:id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: ClientsPrincipal,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    await this.testimonials.remove(user.sub, id);
  }
}
