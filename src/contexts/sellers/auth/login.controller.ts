import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { LoginService } from './login.service.js';
import { SellersAuth } from './sellers-auth.decorator.js';
import type { SellersPrincipal } from './sellers-principal.js';

const loginSchema = z.object({
  email: z.string(),
  password: z.string(),
  selectedRole: z.string().nullish(),
});

const impersonateSchema = z.object({ email: z.string() });

@Controller('sellers/auth')
export class LoginController {
  constructor(private readonly login: LoginService) {}

  /** dataService.login */
  @Post('login')
  @HttpCode(200)
  signIn(@Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>) {
    return this.login.login(body.email, body.password, body.selectedRole);
  }

  /** dataService.getProfileByEmail (modo prueba del Super Admin) */
  @SellersAuth()
  @Post('impersonate')
  @HttpCode(200)
  impersonate(
    @CurrentUser() user: SellersPrincipal,
    @Body({ schema: impersonateSchema })
    body: z.infer<typeof impersonateSchema>,
  ) {
    return this.login.impersonate(user, body.email);
  }
}
