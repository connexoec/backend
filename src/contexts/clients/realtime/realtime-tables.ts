/**
 * Tablas que el frontend escuchaba con Supabase Realtime y la columna de su
 * dueño (la de la política RLS de lectura). Solo se pueden escuchar filas
 * propias: el filtro debe ser `<columna>=eq.<usuario de la sesión>`.
 */
export const OWNER_REALTIME_TABLES: Readonly<Record<string, string>> = {
  links: 'userId',
  notifications: 'user_id',
  orders: 'restaurant_id',
  gastro_reservations: 'restaurant_id',
  gastro_inventory: 'restaurant_id',
  gastro_purchases: 'restaurant_id',
  gastro_clients: 'restaurant_id',
  ecom_orders: 'seller_id',
  ecom_appointments: 'seller_id',
  ecom_clients: 'seller_id',
  barber_reservations: 'barber_id',
  barber_clients: 'barber_id',
  gym_bookings: 'gym_profile_id',
  hotel_bookings: 'hotel_profile_id',
  realty_agents: 'agency_profile_id',
  realty_leads: 'agency_profile_id',
  realty_clients: 'agency_profile_id',
  realty_properties: 'agency_profile_id',
  stage_class_bookings: 'stage_profile_id',
  stage_fans: 'profile_id',
  sublima_clients: 'factory_profile_id',
  sublima_orders: 'factory_profile_id',
  sublima_products: 'factory_profile_id',
};

export interface RealtimeFilter {
  column: string;
  value: string;
}

/** `"seller_id=eq.<uuid>"` → { column, value } (formato de Supabase). */
export function parseFilter(
  filter: string | undefined | null,
): RealtimeFilter | null {
  if (!filter) return null;
  const match = /^([A-Za-z_][\w]*)=eq\.(.+)$/.exec(filter.trim());
  return match ? { column: match[1], value: match[2] } : null;
}
