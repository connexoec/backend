import { Inject, Injectable } from '@nestjs/common';
import {
  INVENTORY_REQUESTS_REPOSITORY,
  type InventoryRequestsRepository,
} from '../inventory/inventory.repository.js';
import {
  PROFILES_REPOSITORY,
  type ProfilesRepository,
} from '../profiles/profiles.repository.js';
import {
  SALES_REPOSITORY,
  type SalesRepository,
} from '../sales/sales.repository.js';
import { MasterAdminPolicy } from '../shared/master-admin.policy.js';

/**
 * dataService.purgeAllData: borra todas las ventas, todos los pedidos de stock
 * y todos los perfiles salvo el del Super Admin maestro. Inventario y sedes se
 * conservan.
 */
@Injectable()
export class DataPurgeService {
  constructor(
    @Inject(SALES_REPOSITORY) private readonly sales: SalesRepository,
    @Inject(INVENTORY_REQUESTS_REPOSITORY)
    private readonly requests: InventoryRequestsRepository,
    @Inject(PROFILES_REPOSITORY) private readonly profiles: ProfilesRepository,
    private readonly master: MasterAdminPolicy,
  ) {}

  async purgeAll(): Promise<true> {
    await this.sales.deleteAll();
    await this.requests.deleteAll();
    await this.profiles.deleteAllExceptEmail(
      this.master.masterEmail || '__sin_admin__',
    );
    return true;
  }
}
