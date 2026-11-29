import type {
  InventoryChanges,
  InventoryItem,
  InventoryRequest,
  NewInventoryItem,
} from './inventory.types.js';

export interface InventoryRepository {
  /** Ordenado por nombre ascendente; sin sede = todas. */
  list(sedeId?: string): Promise<InventoryItem[]>;
  findById(id: string): Promise<InventoryItem | null>;
  create(item: NewInventoryItem): Promise<InventoryItem>;
  update(id: string, changes: InventoryChanges): Promise<InventoryItem | null>;
  delete(id: string): Promise<void>;
}

export interface InventoryRequestsRepository {
  create(data: {
    distributor_id: string;
    items: unknown;
    status: string;
    notes: string | null;
  }): Promise<InventoryRequest>;
  findById(id: string): Promise<InventoryRequest | null>;
  /** Ordenados por created_at descendente. */
  list(distributorId?: string): Promise<InventoryRequest[]>;
  updateStatus(id: string, status: string): Promise<InventoryRequest | null>;
  deleteAll(): Promise<void>;
}

export const INVENTORY_REPOSITORY = Symbol('INVENTORY_REPOSITORY');
export const INVENTORY_REQUESTS_REPOSITORY = Symbol(
  'INVENTORY_REQUESTS_REPOSITORY',
);
