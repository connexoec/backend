import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Job, Queue } from 'bullmq';
import type { AlertChannels } from '../../../core/alerts/alert-channels.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import type { AdminEventCreatedEvent } from '../admin/admin-events.service.js';
import { ClientsEvents } from '../shared/clients.events.js';
import { formatAdminEvent } from './admin-event.formatter.js';
import {
  type ErrorProfile,
  formatClientError,
  parseErrorUrl,
} from './client-error.formatter.js';

export const CLIENTS_ALERTS_QUEUE = 'clients-alerts';
export const ERROR_ALERTS = Symbol('ERROR_ALERTS');
export const ADMIN_ALERTS = Symbol('ADMIN_ALERTS');

type AlertJob =
  { kind: 'client-error'; id: string } | { kind: 'admin-event'; id: string };

export interface ClientErrorInput {
  message?: string | null;
  stack?: string | null;
  url?: string | null;
  component?: string | null;
  errorType?: string | null;
  severity?: string | null;
  userAgent?: string | null;
  lastAction?: string | null;
  metadata?: Record<string, unknown> | null;
}

const ERROR_TYPES = ['render', 'window', 'promise', 'manual'];
const SEVERITIES = ['info', 'warning', 'error', 'critical'];
const DEDUP_MS = 2 * 60 * 1000;
const clip = (value: string | null | undefined, max: number) =>
  value == null ? null : value.slice(0, max);

/**
 * Monitoreo de clients. log_client_error guarda el error (sin repetir el mismo
 * en 2 minutos) y, si es grave, encola su aviso. Los eventos del panel Super
 * Admin también se avisan. Antes: triggers con pg_net → notifyError / bright-service.
 */
@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);

  constructor(
    private readonly db: ClientsPrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
    @InjectQueue(CLIENTS_ALERTS_QUEUE) private readonly queue: Queue<AlertJob>,
  ) {}

  /** Port de log_client_error → id del error (o null si no hay mensaje). */
  async logClientError(
    userId: string | undefined,
    input: ClientErrorInput,
  ): Promise<string | null> {
    const message = (input.message ?? '').trim().slice(0, 2000);
    if (!message) return null;
    const type = (input.errorType ?? 'render').toLowerCase();
    const severity = (input.severity ?? 'error').toLowerCase();

    const duplicate = await this.db.clientError.findFirst({
      select: { id: true },
      where: {
        user_id: userId ?? null,
        message,
        created_at: { gt: new Date(this.clock.now().getTime() - DEDUP_MS) },
      },
      orderBy: { created_at: 'desc' },
    });
    if (duplicate) return duplicate.id;

    const row = await this.db.clientError.create({
      data: {
        user_id: userId ?? null,
        url: clip(input.url, 500),
        component: clip(input.component, 200),
        message,
        stack: clip(input.stack, 8000),
        error_type: ERROR_TYPES.includes(type) ? type : 'render',
        severity: SEVERITIES.includes(severity) ? severity : 'error',
        user_agent: clip(input.userAgent, 500),
        last_action: clip(input.lastAction, 500),
        metadata: (input.metadata ?? {}) as object,
      },
    });
    // tg_client_errors_notify: solo los errores 'error' y 'critical'.
    if (row.severity === 'error' || row.severity === 'critical') {
      await this.enqueue({ kind: 'client-error', id: row.id });
      await this.db.clientError.update({
        where: { id: row.id },
        data: { notified_at: new Date() },
      });
    }
    return row.id;
  }

  /** tg_admin_events_notify */
  @OnEvent(ClientsEvents.AdminEventCreated)
  async onAdminEvent({ event }: AdminEventCreatedEvent) {
    await this.enqueue({ kind: 'admin-event', id: event.id });
    await this.db.adminEvent.update({
      where: { id: event.id },
      data: { notified_at: new Date() },
    });
  }

  /** Como pg_net: el aviso nunca hace fallar lo que lo originó. */
  private async enqueue(job: AlertJob) {
    try {
      await this.queue.add(job.kind, job);
    } catch (error) {
      this.logger.warn(
        `No se pudo encolar el aviso ${job.kind}: ${String(error)}`,
      );
    }
  }
}

/** Arma y envía los avisos (antes, las Edge Functions notifyError y bright-service). */
@Processor(CLIENTS_ALERTS_QUEUE)
export class AlertsProcessor extends WorkerHost {
  constructor(
    private readonly db: ClientsPrismaService,
    @Inject(ERROR_ALERTS) private readonly errorAlerts: AlertChannels,
    @Inject(ADMIN_ALERTS) private readonly adminAlerts: AlertChannels,
  ) {
    super();
  }

  async process(job: Job<AlertJob>) {
    if (job.data.kind === 'admin-event') {
      const event = await this.db.adminEvent.findUnique({
        where: { id: job.data.id },
      });
      if (!event) return;
      return this.adminAlerts.send(
        formatAdminEvent({
          ...event,
          details: event.details as Record<string, unknown>,
        }),
      );
    }

    const error = await this.db.clientError.findUnique({
      where: { id: job.data.id },
    });
    if (!error) return;
    const parsed = parseErrorUrl(error.url ?? '');
    const [urlProfile, sessionProfile] = await Promise.all([
      parsed.scope === 'perfil' && parsed.username
        ? this.profile({ username: parsed.username })
        : null,
      error.user_id ? this.profile({ id: error.user_id }) : null,
    ]);
    return this.errorAlerts.send(
      formatClientError(
        { ...error, metadata: error.metadata as Record<string, unknown> },
        urlProfile,
        sessionProfile,
      ),
    );
  }

  private profile(
    where: { id: string } | { username: string },
  ): Promise<ErrorProfile | null> {
    return this.db.profile.findFirst({
      where,
      select: {
        id: true,
        username: true,
        displayName: true,
        theme: true,
        plan: true,
        is_active: true,
        location: true,
      },
    });
  }
}
