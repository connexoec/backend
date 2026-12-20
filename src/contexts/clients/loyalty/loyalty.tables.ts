import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type MedicalRecord,
  type MemberPlan,
  type PetcareRecord,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

/** Historias clínicas (plantilla médica). */
@Injectable()
export class MedicalRecords extends OwnedCrud<MedicalRecord> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.medicalRecord, events, {
      table: 'medical_records',
      ownerColumn: 'profile_id',
      columns: Object.values(Prisma.MedicalRecordScalarFieldEnum),
      orderBy: [{ record_date: 'desc' }, { created_at: 'desc' }],
    });
  }
}

/** Fichas de mascotas (plantilla veterinaria). */
@Injectable()
export class PetcareRecords extends OwnedCrud<PetcareRecord> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.petcareRecord, events, {
      table: 'petcare_records',
      ownerColumn: 'profile_id',
      columns: Object.values(Prisma.PetcareRecordScalarFieldEnum),
      orderBy: [{ record_date: 'desc' }, { created_at: 'desc' }],
    });
  }
}

/** Planes de pago de los socios de cualquier vertical (`system` + `client_id`). */
@Injectable()
export class MemberPlans extends OwnedCrud<MemberPlan> {
  constructor(db: ClientsPrismaService, events: EventEmitter2) {
    super(db.memberPlan, events, {
      table: 'member_plans',
      ownerColumn: 'owner_id',
      columns: Object.values(Prisma.MemberPlanScalarFieldEnum),
      orderBy: [{ created_at: 'asc' }],
    });
  }
}
