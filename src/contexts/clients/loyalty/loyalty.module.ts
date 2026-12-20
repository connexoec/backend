import { Module } from '@nestjs/common';
import { ClientsAuthModule } from '../auth/clients-auth.module.js';
import { OwnedCrudController } from '../shared/owned-crud.controller.js';
import { LoyaltyPublicController } from './loyalty-public.controller.js';
import { LoyaltyPublicService } from './loyalty-public.service.js';
import {
  MedicalRecords,
  MemberPlans,
  PetcareRecords,
} from './loyalty.tables.js';

/** Fidelización transversal: historias clínicas, fichas de mascotas y planes de socios. */
@Module({
  imports: [ClientsAuthModule],
  controllers: [
    OwnedCrudController({
      path: 'clients/medical-records',
      crud: MedicalRecords,
    }),
    OwnedCrudController({
      path: 'clients/petcare-records',
      crud: PetcareRecords,
    }),
    OwnedCrudController({ path: 'clients/member-plans', crud: MemberPlans }),
    LoyaltyPublicController,
  ],
  providers: [
    MedicalRecords,
    PetcareRecords,
    MemberPlans,
    LoyaltyPublicService,
  ],
})
export class ClientsLoyaltyModule {}
