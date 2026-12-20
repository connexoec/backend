import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY,
  type DeviceInput,
  type PushSubscriptionsRepository,
} from './push-subscriptions.repository.js';

/**
 * Dispositivos con avisos push. Port de claim_push_device,
 * list_push_device_accounts y release_push_device_account, más el acceso
 * directo a push_subscriptions que permitían las políticas push_sub_*.
 */
@Injectable()
export class PushDevicesService {
  constructor(
    @Inject(CLIENT_PUSH_SUBSCRIPTIONS_REPOSITORY)
    private readonly subscriptions: PushSubscriptionsRepository,
  ) {}

  /** upsert de la propia suscripción / claim_push_device */
  async register(input: DeviceInput) {
    if (!input.endpoint.trim()) throw new BadRequestException('endpoint vacío');
    await this.subscriptions.upsert(input);
  }

  /** delete de las propias filas con ese endpoint */
  unregister(userId: string, endpoint: string) {
    return this.subscriptions.deleteOwn(userId, endpoint);
  }

  /** list_push_device_accounts: solo si el usuario también está en ese dispositivo. */
  async accounts(userId: string, endpoint: string) {
    if (
      !endpoint.trim() ||
      !(await this.subscriptions.exists(userId, endpoint))
    )
      return [];
    return this.subscriptions.accountsOnEndpoint(endpoint, userId);
  }

  /** release_push_device_account: quita otra cuenta del dispositivo propio. */
  async release(userId: string, endpoint: string, otherUserId: string) {
    if (
      !endpoint.trim() ||
      !(await this.subscriptions.exists(userId, endpoint))
    )
      return false;
    return (await this.subscriptions.deleteOwn(otherUserId, endpoint)) > 0;
  }
}
