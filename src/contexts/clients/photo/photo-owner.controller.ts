import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { PhotoInsightsService } from './photo-insights.service.js';

@ClientsAuth()
@Controller('clients/photo')
export class PhotoOwnerController {
  constructor(private readonly insights: PhotoInsightsService) {}

  /** get_photo_insights */
  @Get('insights')
  get(@CurrentUser() u: ClientsPrincipal) {
    return this.insights.insights(u.sub);
  }
}
