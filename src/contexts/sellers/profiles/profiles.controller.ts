import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import {
  addTeamMemberSchema,
  badgesSchema,
  updateProfileSchema,
  uuidParam,
} from './profiles.schemas.js';
import { ProfilesService } from './profiles.service.js';
import type { z } from 'zod';

@SellersAuth()
@Controller('sellers/profiles')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  /** dataService.getAllProfiles */
  @Get()
  listAll() {
    return this.profiles.listAll();
  }

  /** dataService.getCompliance. Va antes de `:id` para que no la capture. */
  @Get('compliance')
  compliance() {
    return this.profiles.listCompliance();
  }

  /** dataService.getProfile */
  @Get(':id')
  get(@Param('id', { schema: uuidParam }) id: string) {
    return this.profiles.getProfile(id);
  }

  /** dataService.updateProfile */
  @Patch(':id')
  update(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: updateProfileSchema })
    body: z.infer<typeof updateProfileSchema>,
  ) {
    return this.profiles.update(id, body);
  }

  /** dataService.deleteTeamMember */
  @Delete(':id')
  remove(@Param('id', { schema: uuidParam }) id: string) {
    return this.profiles.deleteWithDependents(id);
  }

  /** dataService.certifyUser */
  @Post(':id/certify')
  certify(@Param('id', { schema: uuidParam }) id: string) {
    return this.profiles.certify(id);
  }

  /** dataService.getTeam */
  @Get(':id/team')
  team(@Param('id', { schema: uuidParam }) id: string) {
    return this.profiles.listTeam(id);
  }

  /** dataService.addTeamMember */
  @Post(':id/team')
  addTeamMember(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: addTeamMemberSchema })
    body: z.infer<typeof addTeamMemberSchema>,
  ) {
    return this.profiles.addTeamMember(id, body);
  }

  /** dataService.getUserBadges */
  @Get(':id/badges')
  async badges(@Param('id', { schema: uuidParam }) id: string) {
    return { badges: await this.profiles.getBadges(id) };
  }

  /** dataService.saveUserBadges */
  @Put(':id/badges')
  async saveBadges(
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: badgesSchema }) body: z.infer<typeof badgesSchema>,
  ) {
    await this.profiles.saveBadges(id, body.badges);
    return { badges: body.badges };
  }
}
