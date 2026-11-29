import { BcryptPasswordHasher } from './password-hasher.js';

describe('BcryptPasswordHasher', () => {
  const hasher = new BcryptPasswordHasher();

  it('verifica la clave e ignora espacios a los extremos (como el login original)', async () => {
    const hash = await hasher.hash(' connexo123 ');
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(await hasher.verify('connexo123', hash)).toBe(true);
    expect(await hasher.verify('  connexo123', hash)).toBe(true);
    expect(await hasher.verify('otra', hash)).toBe(false);
  });

  it('rechaza cuando no hay hash guardado', async () => {
    expect(await hasher.verify('x', null)).toBe(false);
  });
});
