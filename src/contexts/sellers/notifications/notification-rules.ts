import type { NotificationPayload } from './notification.types.js';

/**
 * Textos de los avisos automáticos. Port literal de las funciones SQL
 * tg_notify_new_sale, tg_notify_stock_request y tg_notify_stock_status.
 */

const FIVE_MINUTES = 5 * 60 * 1000;

export interface SaleLike {
  id: string;
  created_at: Date;
  seller_id: string | null;
  plan_type: string | null;
  amount: number | null;
  customer_name: string | null;
  customer_notes: string | null;
}

/** Siembras / cargas históricas y escenarios de prueba no se notifican. */
export function isSaleNotifiable(sale: SaleLike, now: Date): boolean {
  if (sale.created_at.getTime() < now.getTime() - FIVE_MINUTES) return false;
  return !(sale.customer_notes ?? '').includes('Escenario prueba');
}

export function saleNotification(
  sale: SaleLike,
  sellerName: string | null,
): NotificationPayload {
  const client =
    sale.customer_name !== null ? ` · Cliente: ${sale.customer_name}` : '';
  return {
    type: 'sale',
    title: `💰 Venta de ${sellerName ?? 'tu red'}`,
    body: `${sale.plan_type ?? 'Plan'} · $${(sale.amount ?? 0).toFixed(2)}${client}`,
    url: '?tab=history',
    data: { sale_id: sale.id, seller_id: sale.seller_id },
  };
}

/** jsonb_array_length(items), o null si no es un arreglo. */
function itemCount(items: unknown): number | null {
  return Array.isArray(items) ? items.length : null;
}

export function stockRequestNotification(
  request: { id: string; distributor_id: string | null; items: unknown },
  distributorName: string | null,
): NotificationPayload {
  const count = itemCount(request.items);
  return {
    type: 'stock',
    title: '📦 Pedido de stock',
    body:
      `${distributorName ?? 'Un distribuidor'} solicitó inventario` +
      (count !== null ? ` (${count} productos)` : ''),
    url: '?tab=inventory',
    data: { request_id: request.id, distributor_id: request.distributor_id },
  };
}

export function stockStatusNotification(request: {
  id: string;
  status: string | null;
}): NotificationPayload {
  const { title, body } =
    request.status === 'APPROVED'
      ? {
          title: '✅ Pedido aprobado',
          body: 'Tu solicitud de inventario fue aprobada y el stock ya está descontado del almacén.',
        }
      : request.status === 'REJECTED'
        ? {
            title: '❌ Pedido rechazado',
            body: 'Tu solicitud de inventario fue rechazada. Revisa el detalle en Inventario.',
          }
        : {
            title: '📦 Pedido actualizado',
            body: `El estado de tu solicitud cambió a ${request.status ?? '?'}.`,
          };
  return {
    type: 'stock_status',
    title,
    body,
    url: '?tab=inventory',
    data: { request_id: request.id, status: request.status },
  };
}
