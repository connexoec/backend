import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { AdminEventsService } from './admin-events.service.js';
import {
  RequirePlatformAdmin,
  RequirePlatformSuperAdmin,
} from './platform-admin.guard.js';
import { PlatformAdminsService } from './platform-admins.service.js';
import { UserAccountsService } from './user-accounts.service.js';

const userIdParam = z.uuid();

const createAccountSchema = z.object({
  email: z.string(),
  password: z.string(),
});

const profileSchema = z.object({
  email: z.string(),
  username: z.string(),
  displayName: z.string(),
  plan: z.string().default('free'),
  theme: z.string().default('default'),
  location: z.string().default('EC'),
});

const operatorSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  note: z.string().nullish(),
});
const activeSchema = z.object({ isActive: z.boolean() });
const passwordSchema = z.object({ password: z.string() });

const eventSchema = z.object({
  eventType: z.string(),
  targetUserId: z.uuid().nullish(),
  targetEmail: z.string().nullish(),
  targetUsername: z.string().nullish(),
  plan: z.string().nullish(),
  theme: z.string().nullish(),
  subscriptionType: z.string().nullish(),
  campaign: z.string().nullish(),
  trialDays: z.number().int().nullish(),
  location: z.string().nullish(),
  actorRole: z.string().nullish(),
  details: z.record(z.string(), z.unknown()).nullish(),
});

/** Administración de la plataforma (panel Super Admin). */
@Controller('clients/admin')
export class AdminController {
  constructor(
    private readonly admins: PlatformAdminsService,
    private readonly accounts: UserAccountsService,
    private readonly events: AdminEventsService,
  ) {}

  /** get_my_admin_role: cualquier usuario autenticado. */
  @ClientsAuth()
  @Get('me')
  me(@CurrentUser() user: ClientsPrincipal) {
    return this.admins.myRole(user.sub);
  }

  /** supabase.auth.signUp desde el panel → { user } */
  @RequirePlatformAdmin()
  @Post('users')
  async createAccount(
    @Body({ schema: createAccountSchema })
    body: z.infer<typeof createAccountSchema>,
  ) {
    return { user: await this.accounts.create(body.email, body.password) };
  }

  /** create_user_profile */
  @RequirePlatformAdmin()
  @Put('users/:userId/profile')
  @HttpCode(204)
  async upsertProfile(
    @Param('userId', { schema: userIdParam }) userId: string,
    @Body({ schema: profileSchema }) body: z.infer<typeof profileSchema>,
  ) {
    await this.accounts.upsertProfile({ userId, ...body });
  }

  /** auto_confirm_user_email */
  @RequirePlatformAdmin()
  @Post('users/:userId/confirm')
  @HttpCode(204)
  async confirm(@Param('userId', { schema: userIdParam }) userId: string) {
    await this.accounts.confirmEmail(userId);
  }

  /** admin_set_user_password */
  @RequirePlatformAdmin()
  @Put('users/:userId/password')
  @HttpCode(204)
  async setPassword(
    @CurrentUser() user: ClientsPrincipal,
    @Param('userId', { schema: userIdParam }) userId: string,
    @Body({ schema: passwordSchema }) body: z.infer<typeof passwordSchema>,
  ) {
    await this.admins.setUserPassword(user.sub, userId, body.password);
  }

  /** delete_user_complete */
  @RequirePlatformSuperAdmin()
  @Delete('users/:userId')
  @HttpCode(204)
  async deleteUser(
    @CurrentUser() user: ClientsPrincipal,
    @Param('userId', { schema: userIdParam }) userId: string,
  ) {
    await this.admins.deleteUser(user.sub, userId);
  }

  /** log_admin_event → { id } */
  @RequirePlatformAdmin()
  @Post('events')
  async logEvent(
    @CurrentUser() user: ClientsPrincipal,
    @Body({ schema: eventSchema }) body: z.infer<typeof eventSchema>,
  ) {
    return { id: await this.events.log(user.sub, body) };
  }

  /** admin_list_admins */
  @RequirePlatformSuperAdmin()
  @Get('admins')
  list() {
    return this.admins.list();
  }

  /** admin_register_operator */
  @RequirePlatformSuperAdmin()
  @Post('operators')
  @HttpCode(204)
  async registerOperator(
    @CurrentUser() user: ClientsPrincipal,
    @Body({ schema: operatorSchema }) body: z.infer<typeof operatorSchema>,
  ) {
    await this.admins.registerOperator(
      user.sub,
      body.userId,
      body.email,
      body.note ?? null,
    );
  }

  /** admin_set_operator_active */
  @RequirePlatformSuperAdmin()
  @Patch('operators/:userId')
  @HttpCode(204)
  async setActive(
    @CurrentUser() user: ClientsPrincipal,
    @Param('userId', { schema: userIdParam }) userId: string,
    @Body({ schema: activeSchema }) body: z.infer<typeof activeSchema>,
  ) {
    await this.admins.setOperatorActive(user.sub, userId, body.isActive);
  }

  /** admin_remove_operator */
  @RequirePlatformSuperAdmin()
  @Delete('operators/:userId')
  @HttpCode(204)
  async removeOperator(
    @CurrentUser() user: ClientsPrincipal,
    @Param('userId', { schema: userIdParam }) userId: string,
  ) {
    await this.admins.removeOperator(user.sub, userId);
  }

  /** admin_delete_admin_profile */
  @RequirePlatformSuperAdmin()
  @Delete('operators/:userId/profile')
  @HttpCode(204)
  async deleteOperatorProfile(
    @Param('userId', { schema: userIdParam }) userId: string,
  ) {
    await this.admins.deleteOperatorProfile(userId);
  }
}
