import { normalizeDevice } from '../analytics/analytics.service.js';
import { ownerLabel } from '../notifications/push-delivery.service.js';
import { parseFilter } from '../realtime/realtime-tables.js';

describe('helpers de clients', () => {
  it('normalizeDevice', () => {
    expect(normalizeDevice(' Mobile ')).toBe('mobile');
    expect(normalizeDevice('desktop')).toBe('desktop');
    expect(normalizeDevice('tablet')).toBeNull();
    expect(normalizeDevice(null)).toBeNull();
  });

  it('ownerLabel recorta a 22 caracteres', () => {
    expect(ownerLabel('Pizzería')).toBe('Pizzería · ');
    expect(ownerLabel('Restaurante El Gran Sabor Quiteño')).toBe(
      'Restaurante El Gran S… · ',
    );
    expect(ownerLabel('  ')).toBe('');
  });

  it('parseFilter con el formato de Supabase', () => {
    expect(parseFilter('seller_id=eq.abc-123')).toEqual({
      column: 'seller_id',
      value: 'abc-123',
    });
    expect(parseFilter('userId=eq.x')).toEqual({
      column: 'userId',
      value: 'x',
    });
    expect(parseFilter('a=gt.1')).toBeNull();
    expect(parseFilter(undefined)).toBeNull();
  });
});
