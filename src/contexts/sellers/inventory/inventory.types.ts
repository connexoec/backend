export interface InventoryItem {
  id: string;
  created_at: Date;
  name: string;
  description: string | null;
  category: string | null;
  stock_quantity: number;
  unit_type: string | null;
  detail_packaging: string | null;
  price: number;
  sede_id: string | null;
}

export type NewInventoryItem = Omit<InventoryItem, 'id' | 'created_at'>;
export type InventoryChanges = Partial<Omit<InventoryItem, 'id'>>;

export interface InventoryRequestItem {
  product_id: string;
  quantity: number | string;
  product_name?: string;
  [key: string]: unknown;
}

export interface InventoryRequest {
  id: string;
  created_at: Date;
  distributor_id: string | null;
  items: unknown;
  status: string | null;
  notes: string | null;
}

export interface InventoryRequestCreatedEvent {
  request: InventoryRequest;
}

export interface InventoryRequestStatusChangedEvent {
  request: InventoryRequest;
  previousStatus: string | null;
}
