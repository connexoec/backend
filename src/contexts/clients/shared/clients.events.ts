/**
 * Eventos de dominio de clients. Reemplazan a los triggers de Postgres del
 * proyecto Supabase (los tg_notify_* y los que llamaban a Edge Functions con
 * pg_net) y a Supabase Realtime.
 */
export const ClientsEvents = {
  AdminEventCreated: 'clients.admin-event.created',
  /** Cualquier fila insertada, actualizada o borrada (tiempo real). */
  RowChanged: 'clients.row.changed',
} as const;
