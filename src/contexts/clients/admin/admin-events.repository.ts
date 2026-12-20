import { Injectable } from '@nestjs/common';
import type {
  AdminEvent,
  Prisma,
} from '../../../generated/prisma-clients/client.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';

export type NewAdminEvent = Omit<
  Prisma.AdminEventUncheckedCreateInput,
  'id' | 'created_at'
>;

export interface AdminEventsRepository {
  create(event: NewAdminEvent): Promise<AdminEvent>;
  actorEmail(userId: string): Promise<string | null>;
}

export const ADMIN_EVENTS_REPOSITORY = Symbol('ADMIN_EVENTS_REPOSITORY');

@Injectable()
export class PrismaAdminEventsRepository implements AdminEventsRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  create(event: NewAdminEvent) {
    return this.db.adminEvent.create({ data: event });
  }

  async actorEmail(userId: string) {
    const row = await this.db.authUser.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    return row?.email ?? null;
  }
}
