import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { Public } from '../../../core/auth/public.decorator.js';
import { RequirePlatformAdmin } from '../admin/platform-admin.guard.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { profileChangesSchema } from './profile-columns.js';
import { AdminProfilesService } from './admin-profiles.service.js';
import { ClientProfilesService } from './profiles.service.js';

const idParam = z.uuid();
const byEmailQuery = z.object({ email: z.string().min(1) });
const activeSchema = z.object({ isActive: z.boolean() });
const planThemeSchema = z.object({ plan: z.string(), theme: z.string() });

@ClientsAuth()
@Controller('clients')
export class ClientProfilesController {
  constructor(
    private readonly profiles: ClientProfilesService,
    private readonly adminProfiles: AdminProfilesService,
  ) {}

  /** Perfil público por username (`.eq('username', key).limit(1)`). */
  @Public()
  @Get('profiles/by-username/:username')
  byUsername(@Param('username') username: string) {
    return this.profiles.getByUsername(username);
  }

  /** Perfiles con el mismo correo (sub-perfiles). */
  @Public()
  @Get('profiles')
  byEmail(@Query({ schema: byEmailQuery }) q: z.infer<typeof byEmailQuery>) {
    return this.profiles.listByEmail(q.email);
  }

  /** Perfil público por id (`select('*').eq('id', …)`). */
  @Public()
  @Get('profiles/:id')
  byId(@Param('id', { schema: idParam }) id: string) {
    return this.profiles.getById(id);
  }

  /** `update(cambios).eq('id', user.id)` → fila actualizada */
  @Patch('profiles/me')
  updateOwn(
    @CurrentUser() user: ClientsPrincipal,
    @Body({ schema: profileChangesSchema }) body: Record<string, unknown>,
  ) {
    return this.profiles.updateOwn(user.sub, body);
  }

  /** `upsert(payload)` de la propia fila */
  @Put('profiles/me')
  upsertOwn(
    @CurrentUser() user: ClientsPrincipal,
    @Body({ schema: profileChangesSchema }) body: Record<string, unknown>,
  ) {
    return this.profiles.upsertOwn(user.sub, body);
  }

  /** Listado del panel Super Admin. */
  @RequirePlatformAdmin()
  @Get('admin/profiles')
  listForAdmin() {
    return this.adminProfiles.list();
  }

  /** set_profile_active */
  @RequirePlatformAdmin()
  @Patch('admin/profiles/:id/active')
  @HttpCode(204)
  async setActive(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: activeSchema }) body: z.infer<typeof activeSchema>,
  ) {
    await this.adminProfiles.setActive(id, body.isActive);
  }

  /** update_user_plan_theme */
  @RequirePlatformAdmin()
  @Put('admin/profiles/:id/plan-theme')
  @HttpCode(204)
  async setPlanTheme(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: planThemeSchema }) body: z.infer<typeof planThemeSchema>,
  ) {
    await this.adminProfiles.setPlanTheme(id, body.plan, body.theme);
  }
}
