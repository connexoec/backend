import type { SaleRecord } from './sale.types.js';

export interface SaleCreatedEvent {
  sale: SaleRecord;
}
