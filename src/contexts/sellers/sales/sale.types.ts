export interface SaleRecord {
  id: string;
  created_at: Date;
  seller_id: string | null;
  plan_type: string | null;
  amount: number;
  commission_earned: number;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  customer_company: string | null;
  customer_notes: string | null;
  status: string | null;
  sede_id: string | null;
  profile_type: string | null;
}

export type NewSale = Partial<Omit<SaleRecord, 'id'>>;
export type SaleChanges = Partial<Omit<SaleRecord, 'id'>>;

export interface SaleFilter {
  sellerIds?: string[];
  since?: Date;
  /** Equivale a `.ilike('plan_type', '%valor%')`. */
  planTypeContains?: string;
}
