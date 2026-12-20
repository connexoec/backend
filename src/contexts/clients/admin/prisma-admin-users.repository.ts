import { Injectable } from '@nestjs/common';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import type {
  AdminListItem,
  AdminUsersRepository,
} from './admin-users.repository.js';

@Injectable()
export class PrismaAdminUsersRepository implements AdminUsersRepository {
  constructor(private readonly db: ClientsPrismaService) {}

  findByUserId(userId: string) {
    return this.db.adminUser.findUnique({
      where: { user_id: userId },
      select: {
        user_id: true,
        email: true,
        role: true,
        is_active: true,
        note: true,
        created_at: true,
      },
    });
  }

  async listWithLastSignIn(): Promise<AdminListItem[]> {
    const rows = await this.db.adminUser.findMany({
      include: { users: { select: { last_sign_in_at: true } } },
    });
    return rows
      .map(({ users, created_by: _by, ...a }) => ({
        ...a,
        last_sign_in: users?.last_sign_in_at ?? null,
      }))
      .sort(
        (a, b) =>
          Number(b.role === 'super_admin') - Number(a.role === 'super_admin') ||
          b.created_at.getTime() - a.created_at.getTime(),
      );
  }

  async upsertOperator(data: {
    userId: string;
    email: string;
    note: string | null;
    createdBy: string;
  }) {
    await this.db.adminUser.upsert({
      where: { user_id: data.userId },
      create: {
        user_id: data.userId,
        email: data.email,
        role: 'operator',
        is_active: true,
        note: data.note,
        created_by: data.createdBy,
      },
      // ON CONFLICT: reactiva, actualiza el correo y conserva la nota si no viene otra.
      update: {
        is_active: true,
        email: data.email,
        ...(data.note !== null && { note: data.note }),
      },
    });
  }

  async delete(userId: string) {
    await this.db.adminUser.deleteMany({ where: { user_id: userId } });
  }

  async setActive(userId: string, isActive: boolean) {
    await this.db.adminUser.updateMany({
      where: { user_id: userId },
      data: { is_active: isActive },
    });
  }
}
