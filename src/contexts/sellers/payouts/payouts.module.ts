import { Module } from '@nestjs/common';
import { SellersAuthModule } from '../auth/sellers-auth.module.js';
import { PayoutsController } from './payouts.controller.js';
import { PayoutsService } from './payouts.service.js';

@Module({
  imports: [SellersAuthModule],
  controllers: [PayoutsController],
  providers: [PayoutsService],
})
export class PayoutsModule {}
