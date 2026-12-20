import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { ClientNotificationsModule } from '../notifications/notifications.module.js';
import { BusinessProfileService } from '../shared/business-profile.service.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { StagePublicController } from './stage-public.controller.js';
import { StagePublicService } from './stage-public.service.js';
import { StageClassBookings, StageClasses, StageFans } from './stage.tables.js';

/** Vertical stage: panel del artista/academia y plantilla pública. */
@Module({
  imports: [ClientsAuthModule, ClientNotificationsModule],
  controllers: [
    OwnedCrudController({
      path: 'clients/stage/classes',
      crud: StageClasses,
      bulkCreate: true,
    }),
    OwnedCrudController({
      path: 'clients/stage/bookings',
      crud: StageClassBookings,
    }),
    // stage_fans: el dueño lee, edita y borra; el alta es pública (join_stage_fanbase).
    OwnedCrudController({
      path: 'clients/stage/fans',
      crud: StageFans,
      operations: ['list', 'update', 'remove'],
    }),
    StagePublicController,
  ],
  providers: [
    StageClasses,
    StageClassBookings,
    StageFans,
    StagePublicService,
    BusinessProfileService,
  ],
})
export class ClientsStageModule {}
