import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { AdminEvent } from '../../../generated/prisma-clients/client.js';
import { ClientsEvents } from '../shared/clients.events.js';
import {
  ADMIN_EVENTS_REPOSITORY,
  type AdminEventsRepository,
} from './admin-events.repository.js';

export const ADMIN_EVENT_TYPES = [
  'profile_created',
  'profile_activated',
  'profile_deactivated',
  'plan_theme_changed',
] as const;

export interface AdminEventInput {
  eventType: string;
  targetUserId?: string | null;
  targetEmail?: string | null;
  targetUsername?: string | null;
  plan?: string | null;
  theme?: string | null;
  subscriptionType?: string | null;
  campaign?: string | null;
  trialDays?: number | null;
  location?: string | null;
  actorRole?: string | null;
  details?: Record<string, unknown> | null;
}

export interface AdminEventCreatedEvent {
  event: AdminEvent;
}

const cut = (value: string | null | undefined, max: number) =>
  value == null ? null : value.slice(0, max);

/**
 * Port de log_admin_event. Al guardar emite `AdminEventCreated`, que reemplaza al
 * trigger trg_admin_events_notify (pg_net → Edge Function bright-service).
 */
@Injectable()
export class AdminEventsService {
  constructor(
    @Inject(ADMIN_EVENTS_REPOSITORY)
    private readonly repository: AdminEventsRepository,
    private readonly events: EventEmitter2,
  ) {}

  async log(actorId: string, input: AdminEventInput): Promise<string> {
    const type = (input.eventType ?? '').toLowerCase();
    if (!(ADMIN_EVENT_TYPES as readonly string[]).includes(type)) {
      throw new BadRequestException(`event_type invalido: ${input.eventType}`);
    }
    const event = await this.repository.create({
      event_type: type,
      actor_id: actorId,
      actor_email: await this.repository.actorEmail(actorId),
      actor_role: cut(input.actorRole, 40),
      target_user_id: input.targetUserId ?? null,
      target_email: cut(input.targetEmail, 200),
      target_username: cut(input.targetUsername, 200),
      plan: cut(input.plan, 40),
      theme: cut(input.theme, 40),
      subscription_type: cut(input.subscriptionType, 40),
      campaign: cut(input.campaign, 200),
      trial_days: input.trialDays ?? null,
      location: cut(input.location, 100),
      details: (input.details ?? {}) as object,
    });
    await this.events.emitAsync(ClientsEvents.AdminEventCreated, {
      event,
    } satisfies AdminEventCreatedEvent);
    return event.id;
  }
}
