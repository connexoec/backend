import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Lead, Prisma } from '../../../generated/prisma-clients/client.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { Inject } from '@nestjs/common';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import {
  OwnedCrud,
  type OwnedCrudOptions,
  ownedChangesSchema,
} from '../shared/owned-crud.js';

export const LEADS_TABLE: OwnedCrudOptions = {
  table: 'leads',
  ownerColumn: 'userId',
  columns: Object.values(Prisma.LeadScalarFieldEnum),
};

export const leadChangesSchema = ownedChangesSchema(LEADS_TABLE);

export interface LeadInput {
  ownerId: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const HOUR_MS = 3600 * 1000;
const MAX_LEADS_PER_HOUR = 10;

const cut = (value: string | null | undefined, max: number) =>
  value == null ? null : value.trim().slice(0, max);

/**
 * Contactos que dejan los visitantes en el perfil (tabla leads). El dueño los
 * lee, edita y borra; cualquiera puede enviar uno (submit_lead).
 */
@Injectable()
export class ContactsService extends OwnedCrud<Lead> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {
    super(db.lead, events, LEADS_TABLE);
  }

  /** Port de submit_lead → { ok } o { ok: false, error } */
  async submit(input: LeadInput): Promise<{ ok: boolean; error?: string }> {
    const name = (input.name ?? '').trim();
    const email = (input.email ?? '').trim().toLowerCase();

    if (!(await this.db.profile.count({ where: { id: input.ownerId } }))) {
      return { ok: false, error: 'perfil_no_encontrado' };
    }
    if (name.length < 2) return { ok: false, error: 'nombre_corto' };
    if (!EMAIL.test(email)) return { ok: false, error: 'email_invalido' };

    const recent = await this.db.lead.count({
      where: {
        userId: input.ownerId,
        created_at: { gt: new Date(this.clock.now().getTime() - HOUR_MS) },
      },
    });
    if (recent >= MAX_LEADS_PER_HOUR)
      return { ok: false, error: 'demasiados_envios' };

    const lead = await this.db.lead.create({
      data: {
        userId: input.ownerId,
        name: name.slice(0, 120),
        email: email.slice(0, 160),
        phone: cut(input.phone, 40),
        notes: cut(input.notes, 1000),
      },
    });
    await this.emit('INSERT', lead);
    // Antes: trigger tg_notify_leads.
    await this.notifications.notifyOwner(lead.userId, {
      type: 'lead',
      title: 'Nuevo contacto 🤝',
      body: 'Alguien dejó sus datos en tu perfil.',
      url: '?tab=contacts',
      data: { id: lead.id },
    });
    return { ok: true };
  }
}
