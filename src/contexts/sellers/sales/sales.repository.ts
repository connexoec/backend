import type {
  NewSale,
  SaleChanges,
  SaleFilter,
  SaleRecord,
} from './sale.types.js';

export interface SalesRepository {
  create(sale: NewSale): Promise<SaleRecord>;
  createMany(sales: NewSale[]): Promise<void>;
  findById(id: string): Promise<SaleRecord | null>;
  /** Ordenadas por created_at descendente. */
  list(filter: SaleFilter): Promise<SaleRecord[]>;
  count(filter: SaleFilter): Promise<number>;
  update(id: string, changes: SaleChanges): Promise<SaleRecord | null>;
  delete(id: string): Promise<void>;
  deleteAll(): Promise<void>;
}

export const SALES_REPOSITORY = Symbol('SALES_REPOSITORY');
