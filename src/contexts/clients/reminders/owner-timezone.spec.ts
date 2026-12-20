import { ownerTimezone } from './owner-timezone.js';

describe('ownerTimezone', () => {
  it('usa reminder_tz si existe', () => {
    expect(ownerTimezone(' Europe/Madrid ', 'Quito')).toBe('Europe/Madrid');
  });

  it('deduce la zona por país o capital, nunca por fragmentos cortos', () => {
    expect(ownerTimezone(null, 'Bogotá, Colombia')).toBe('America/Bogota');
    expect(ownerTimezone('', 'Calle Esperanza, Quito')).toBe(
      'America/Guayaquil',
    );
    expect(ownerTimezone(null, 'Barcelona')).toBe('Europe/Madrid');
    expect(ownerTimezone(null, null)).toBe('America/Guayaquil');
  });
});
