import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { TestimonialsController } from './testimonials.controller.js';
import { TestimonialsService } from './testimonials.service.js';

@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [TestimonialsController],
  providers: [TestimonialsService],
})
export class ClientsTestimonialsModule {}
