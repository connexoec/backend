import {
  isSaleNotifiable,
  saleNotification,
  stockRequestNotification,
  stockStatusNotification,
} from './notification-rules.js';

/** Paridad con las funciones SQL tg_notify_* del proyecto Supabase de sellers. */
describe('notification-rules', () => {
  const now = new Date('2026-11-20T15:00:00Z');
  const base = {
    id: 'sale-1',
    created_at: now,
    seller_id: 'seller-1',
    plan_type: 'PRO MENSUAL',
    amount: 9,
    customer_name: 'Ana',
    customer_notes: null,
  };

  describe('isSaleNotifiable', () => {
    it('notifica ventas recientes', () => {
      expect(isSaleNotifiable(base, now)).toBe(true);
    });
    it('ignora ventas de hace más de 5 minutos (cargas históricas)', () => {
      expect(
        isSaleNotifiable(
          { ...base, created_at: new Date(now.getTime() - 301_000) },
          now,
        ),
      ).toBe(false);
    });
    it('ignora los escenarios de prueba', () => {
      expect(
        isSaleNotifiable(
          { ...base, customer_notes: 'Escenario prueba completo.' },
          now,
        ),
      ).toBe(false);
    });
  });

  it('texto de venta', () => {
    expect(saleNotification(base, 'Juan')).toEqual({
      type: 'sale',
      title: '💰 Venta de Juan',
      body: 'PRO MENSUAL · $9.00 · Cliente: Ana',
      url: '?tab=history',
      data: { sale_id: 'sale-1', seller_id: 'seller-1' },
    });
  });

  it('texto de venta con valores nulos', () => {
    const n = saleNotification(
      { ...base, plan_type: null, amount: null, customer_name: null },
      null,
    );
    expect(n.title).toBe('💰 Venta de tu red');
    expect(n.body).toBe('Plan · $0.00');
  });

  it('pedido de stock con y sin lista de productos', () => {
    const req = { id: 'r1', distributor_id: 'd1', items: [{}, {}] };
    expect(stockRequestNotification(req, 'Dist')).toMatchObject({
      type: 'stock',
      title: '📦 Pedido de stock',
      body: 'Dist solicitó inventario (2 productos)',
      url: '?tab=inventory',
      data: { request_id: 'r1', distributor_id: 'd1' },
    });
    expect(stockRequestNotification({ ...req, items: null }, null).body).toBe(
      'Un distribuidor solicitó inventario',
    );
  });

  it.each([
    [
      'APPROVED',
      '✅ Pedido aprobado',
      'Tu solicitud de inventario fue aprobada y el stock ya está descontado del almacén.',
    ],
    [
      'REJECTED',
      '❌ Pedido rechazado',
      'Tu solicitud de inventario fue rechazada. Revisa el detalle en Inventario.',
    ],
    [
      'SHIPPED',
      '📦 Pedido actualizado',
      'El estado de tu solicitud cambió a SHIPPED.',
    ],
  ])('cambio de estado %s', (status, title, body) => {
    expect(stockStatusNotification({ id: 'r1', status })).toEqual({
      type: 'stock_status',
      title,
      body,
      url: '?tab=inventory',
      data: { request_id: 'r1', status },
    });
  });
});
