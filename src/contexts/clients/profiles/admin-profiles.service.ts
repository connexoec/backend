import { Inject, Injectable } from '@nestjs/common';
import {
  CLIENT_PROFILES_REPOSITORY,
  type ProfilesRepository,
} from './profiles.repository.js';

/** Operaciones del panel Super Admin sobre perfiles. */
@Injectable()
export class AdminProfilesService {
  constructor(
    @Inject(CLIENT_PROFILES_REPOSITORY)
    private readonly profiles: ProfilesRepository,
  ) {}

  list() {
    return this.profiles.listForAdmin();
  }

  /** set_profile_active */
  async setActive(userId: string, isActive: boolean) {
    await this.profiles.update(userId, { is_active: isActive });
  }

  /** update_user_plan_theme */
  async setPlanTheme(userId: string, plan: string, theme: string) {
    await this.profiles.update(userId, { plan, theme });
  }
}
