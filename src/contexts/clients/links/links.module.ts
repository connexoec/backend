import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { LinksController } from './links.controller.js';
import { LinksService } from './links.service.js';

@Module({
  imports: [ClientsAuthModule],
  controllers: [LinksController],
  providers: [LinksService],
  exports: [LinksService],
})
export class ClientsLinksModule {}
