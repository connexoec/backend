import { Injectable } from '@nestjs/common';
import { SellersPrismaService } from '../../../core/database/sellers-prisma.service.js';
import type {
  PushSubscriptionInput,
  PushSubscriptionsRepository,
} from './push-subscriptions.repository.js';

@Injectable()
export class PrismaPushSubscriptionsRepository implements PushSubscriptionsRepository {
  constructor(private readonly db: SellersPrismaService) {}

  upsert(input: PushSubscriptionInput) {
    const { user_id, endpoint, ...keys } = input;
    return this.db.pushSubscription.upsert({
      where: { user_id_endpoint: { user_id, endpoint } },
      create: { user_id, endpoint, ...keys },
      update: keys,
    });
  }

  listByUser(userId: string) {
    return this.db.pushSubscription.findMany({ where: { user_id: userId } });
  }

  async exists(userId: string, endpoint: string) {
    const found = await this.db.pushSubscription.findUnique({
      select: { id: true },
      where: { user_id_endpoint: { user_id: userId, endpoint } },
    });
    return !!found;
  }

  async deleteByEndpoint(endpoint: string, userId?: string) {
    await this.db.pushSubscription.deleteMany({
      where: { endpoint, ...(userId && { user_id: userId }) },
    });
  }
}
