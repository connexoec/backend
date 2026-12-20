import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type PendingTestimonial,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { ClientNotificationsService } from '../notifications/notifications.service.js';
import { OwnedCrud } from '../shared/owned-crud.js';

export interface TestimonialInput {
  ownerId: string;
  quote?: string | null;
  author?: string | null;
  authorTitle?: string | null;
}

const HOUR_MS = 3600 * 1000;
const MAX_PER_HOUR = 5;

/**
 * Reseñas que los visitantes envían para aprobación (pending_testimonials).
 * El dueño las lee y las borra (al aprobarlas o rechazarlas).
 */
@Injectable()
export class TestimonialsService extends OwnedCrud<PendingTestimonial> {
  constructor(
    private readonly db: ClientsPrismaService,
    events: EventEmitter2,
    private readonly notifications: ClientNotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {
    super(db.pendingTestimonial, events, {
      table: 'pending_testimonials',
      ownerColumn: 'userId',
      columns: Object.values(Prisma.PendingTestimonialScalarFieldEnum),
    });
  }

  /** Port de submit_testimonial → { ok, id } o { ok: false, error } */
  async submit(
    input: TestimonialInput,
  ): Promise<{ ok: boolean; id?: string; error?: string }> {
    const quote = (input.quote ?? '').trim();
    const author = (input.author ?? '').trim();
    const title = (input.authorTitle ?? '').trim() || null;

    if (!(await this.db.profile.count({ where: { id: input.ownerId } }))) {
      return { ok: false, error: 'perfil_no_encontrado' };
    }
    if (quote.length < 10) return { ok: false, error: 'texto_corto' };
    if (author.length < 2) return { ok: false, error: 'nombre_corto' };

    const recent = await this.db.pendingTestimonial.count({
      where: {
        userId: input.ownerId,
        created_at: { gt: new Date(this.clock.now().getTime() - HOUR_MS) },
      },
    });
    if (recent >= MAX_PER_HOUR)
      return { ok: false, error: 'demasiadas_resenas' };

    const row = await this.db.pendingTestimonial.create({
      data: {
        userId: input.ownerId,
        quote: quote.slice(0, 1500),
        author: author.slice(0, 120),
        authorTitle: title ? title.slice(0, 120) : null,
      },
    });
    await this.emit('INSERT', row);
    // Antes: trigger tg_notify_testimonials.
    await this.notifications.notifyOwner(row.userId, {
      type: 'testimonial',
      title: 'Nueva reseña ⭐',
      body: 'Recibiste una reseña para aprobar.',
      url: '?tab=appearance',
      data: { id: row.id },
    });
    return { ok: true, id: row.id };
  }
}
