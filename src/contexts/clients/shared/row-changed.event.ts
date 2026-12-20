/**
 * Cambio de una fila, con la forma que entregaba Supabase Realtime
 * (`postgres_changes`): tabla, tipo de evento y la fila nueva / anterior.
 * Lo emiten los servicios al escribir; el gateway de tiempo real lo reenvía.
 */
export interface RowChangedEvent<T extends object = object> {
  table: string;
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  row: T;
  old?: Partial<T>;
}
