import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { ContactsService, leadChangesSchema } from './contacts.service.js';

const idParam = z.uuid();
const submitSchema = z.object({
  ownerId: z.uuid(),
  name: z.string().nullish(),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  notes: z.string().nullish(),
});

@ClientsAuth()
@Controller('clients/leads')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  /** Mis contactos (`select('*').eq('userId', user.id)`). */
  @Get()
  list(@CurrentUser() user: ClientsPrincipal) {
    return this.contacts.list(user.sub);
  }

  /** submit_lead (público) */
  @Public()
  @Post('submit')
  @HttpCode(200)
  submit(@Body({ schema: submitSchema }) body: z.infer<typeof submitSchema>) {
    return this.contacts.submit(body);
  }

  /** `update(…).eq('id', leadId).select('*').single()` */
  @Patch(':id')
  update(
    @CurrentUser() user: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: leadChangesSchema })
    body: z.infer<typeof leadChangesSchema>,
  ) {
    return this.contacts.update(user.sub, id, body);
  }

  /** `delete().eq('id', leadId)` */
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    await this.contacts.remove(user.sub, id);
  }
}
