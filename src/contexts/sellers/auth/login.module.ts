import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { SellersSharedModule } from '../shared/sellers-shared.module.js';
import { LoginController } from './login.controller.js';
import { LoginService } from './login.service.js';
import { SellersAuthModule } from './sellers-auth.module.js';

@Module({
  imports: [ProfilesModule, SellersAuthModule, SellersSharedModule],
  controllers: [LoginController],
  providers: [LoginService],
})
export class LoginModule {}
