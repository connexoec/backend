import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { LoginService } from './login.service.js';

const loginSchema = z.object({
  email: z.string(),
  password: z.string(),
  selectedRole: z.string().nullish(),
});

@Controller('sellers/auth')
export class LoginController {
  constructor(private readonly login: LoginService) {}

  /** dataService.login */
  @Post('login')
  @HttpCode(200)
  signIn(@Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>) {
    return this.login.login(body.email, body.password, body.selectedRole);
  }
}
