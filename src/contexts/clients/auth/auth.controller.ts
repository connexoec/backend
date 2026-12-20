import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { Public } from '../../../core/auth/public.decorator.js';
import { AuthService } from './auth.service.js';
import { ClientsAuth } from './clients-auth.guard.js';
import type { ClientsPrincipal } from './clients-token.service.js';

const signInSchema = z.object({ email: z.string(), password: z.string() });
const refreshSchema = z.object({ refresh_token: z.string().min(1) });
const signOutSchema = z.object({ refresh_token: z.string().optional() });
const recoverSchema = z.object({ email: z.string().min(1) });
const verifySchema = z.object({
  token: z.string().min(1),
  type: z.enum(['signup', 'recovery']),
});
const updateUserSchema = z.object({ password: z.string() });

/** Endpoints que reemplazan a Supabase Auth en la app de clients. */
@ClientsAuth()
@Controller('clients/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** supabase.auth.signInWithPassword */
  @Public()
  @Post('token')
  @HttpCode(200)
  signIn(@Body({ schema: signInSchema }) body: z.infer<typeof signInSchema>) {
    return this.auth.signInWithPassword(body.email, body.password);
  }

  /** Renovación de sesión (supabase-js lo hacía solo). */
  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(
    @Body({ schema: refreshSchema }) body: z.infer<typeof refreshSchema>,
  ) {
    return this.auth.refresh(body.refresh_token);
  }

  /** supabase.auth.signOut */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async signOut(
    @Body({ schema: signOutSchema }) body: z.infer<typeof signOutSchema>,
  ) {
    await this.auth.signOut(body.refresh_token);
  }

  /** supabase.auth.resetPasswordForEmail */
  @Public()
  @Post('recover')
  @HttpCode(200)
  async recover(
    @Body({ schema: recoverSchema }) body: z.infer<typeof recoverSchema>,
  ) {
    await this.auth.sendRecovery(body.email);
    return {};
  }

  /** Canje de los enlaces de los correos (bienvenida, recuperación) por una sesión. */
  @Public()
  @Post('verify')
  @HttpCode(200)
  verify(@Body({ schema: verifySchema }) body: z.infer<typeof verifySchema>) {
    return this.auth.verify(body.type, body.token);
  }

  /** supabase.auth.getUser */
  @Get('user')
  user(@CurrentUser() user: ClientsPrincipal) {
    return this.auth.getUser(user.sub);
  }

  /** supabase.auth.updateUser({ password }) */
  @Put('user')
  updateUser(
    @CurrentUser() user: ClientsPrincipal,
    @Body({ schema: updateUserSchema }) body: z.infer<typeof updateUserSchema>,
  ) {
    return this.auth.updatePassword(user.sub, body.password);
  }
}
