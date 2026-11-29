import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import { DataPurgeService } from './data-purge.service.js';
import { ScenarioSeederService } from './scenario-seeder.service.js';

const seedSchema = z.object({ adminId: z.uuid().nullish() });

@SellersAuth()
@Controller('sellers/admin')
export class AdminController {
  constructor(
    private readonly purge: DataPurgeService,
    private readonly seeder: ScenarioSeederService,
  ) {}

  /** dataService.purgeAllData */
  @Post('purge')
  @HttpCode(200)
  purgeAll() {
    return this.purge.purgeAll();
  }

  /** dataService.seedCompleteScenario */
  @Post('seed-scenario')
  seed(@Body({ schema: seedSchema }) body: z.infer<typeof seedSchema>) {
    return this.seeder.seed(body.adminId ?? null);
  }
}
