/**
 * Eventos de dominio de sellers. Reemplazan a los triggers de Postgres del
 * proyecto Supabase (trg_notify_new_sale, trg_notify_stock_request,
 * trg_notify_stock_status y trg_notifications_push).
 */
export const SellersEvents = {
  SaleCreated: 'sellers.sale.created',
  InventoryRequestCreated: 'sellers.inventory-request.created',
  InventoryRequestStatusChanged: 'sellers.inventory-request.status-changed',
  NotificationCreated: 'sellers.notification.created',
} as const;
