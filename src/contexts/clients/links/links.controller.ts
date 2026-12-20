import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { Public } from '../../../core/auth/public.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { linkChangesSchema, LinksService } from './links.service.js';

const listQuery = z.object({ userId: z.uuid() });
const idParam = z.uuid();
type Changes = z.infer<typeof linkChangesSchema>;

@ClientsAuth()
@Controller('clients/links')
export class LinksController {
  constructor(private readonly links: LinksService) {}

  /** `select('*').eq('userId', …)` (público) */
  @Public()
  @Get()
  list(@Query({ schema: listQuery }) q: z.infer<typeof listQuery>) {
    return this.links.list(q.userId);
  }

  /** `insert([link]).select().single()` */
  @Post()
  create(
    @CurrentUser() user: ClientsPrincipal,
    @Body({ schema: linkChangesSchema }) body: Changes,
  ) {
    return this.links.create(user.sub, body);
  }

  /** `update(cambios).eq('id', linkId)` */
  @Patch(':id')
  update(
    @CurrentUser() user: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: linkChangesSchema }) body: Changes,
  ) {
    return this.links.update(user.sub, id, body);
  }

  /** `delete().eq('id', linkId)` */
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    await this.links.remove(user.sub, id);
  }
}
