import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { MasterAdminPolicy } from '../shared/master-admin.policy.js';
import {
  FakeHasher,
  InMemoryProfilesRepository,
  profile,
} from '../testing/in-memory.js';
import { LoginService } from './login.service.js';
import type { SellersTokenService } from './sellers-token.service.js';

/** Paridad con dataService.login (mensajes incluidos). */
describe('LoginService', () => {
  let profiles: InMemoryProfilesRepository;
  let service: LoginService;
  const master = {
    matchesCredentials: (email: string, pass: string) =>
      email === 'master@connexo.ec' && pass === 'maestra',
  } as MasterAdminPolicy;
  const tokens = {
    sign: vi.fn(async () => 'jwt'),
  } as unknown as SellersTokenService;

  beforeEach(() => {
    profiles = new InMemoryProfilesRepository();
    service = new LoginService(profiles, new FakeHasher(), master, tokens);
  });

  it('normaliza correo y clave, devuelve el perfil sin hash y un token', async () => {
    profiles.add(
      profile({ email: 'ana@connexo.ec', password_hash: 'hash:secreta' }),
    );
    const result = await service.login('  Ana@Connexo.EC ', ' secreta ');
    expect(result.token).toBe('jwt');
    expect(result.user.email).toBe('ana@connexo.ec');
    expect(result.user).not.toHaveProperty('password_hash');
  });

  it('acepta cuentas viejas guardadas con mayúsculas o espacios', async () => {
    profiles.add(
      profile({ email: ' Vieja@Connexo.ec', password_hash: 'hash:x' }),
    );
    await expect(service.login('vieja@connexo.ec', 'x')).resolves.toBeDefined();
  });

  it('correo inexistente → mensaje original', async () => {
    await expect(service.login('nadie@x.com', 'x')).rejects.toThrow(
      new NotFoundException(
        'No existe ninguna cuenta con ese correo. Revísalo o pide al administrador que la cree.',
      ),
    );
  });

  it('clave incorrecta → mensaje original con la clave temporal', async () => {
    profiles.add(
      profile({ email: 'ana@connexo.ec', password_hash: 'hash:secreta' }),
    );
    await expect(service.login('ana@connexo.ec', 'mal')).rejects.toThrow(
      new UnauthorizedException(
        'La contraseña no coincide. Si la cuenta es nueva, la clave temporal es: connexo123',
      ),
    );
  });

  it('rol elegido distinto al real → acceso denegado', async () => {
    profiles.add(
      profile({
        email: 'v@connexo.ec',
        password_hash: 'hash:x',
        role: 'SELLER',
      }),
    );
    await expect(
      service.login('v@connexo.ec', 'x', 'DISTRIBUIDOR'),
    ).rejects.toThrow(
      new ForbiddenException(
        'Acceso denegado. Tu cuenta está registrada como Vendedor.',
      ),
    );
    await expect(
      service.login('v@connexo.ec', 'x', 'VENDEDOR'),
    ).resolves.toBeDefined();
  });

  it('admin maestro: crea el SUPER_ADMIN la primera vez y entra con sede GLOBAL', async () => {
    const first = await service.login('master@connexo.ec', 'maestra');
    expect(first.user).toMatchObject({
      role: 'SUPER_ADMIN',
      full_name: 'Super Admin',
      is_certified: true,
      sede_asignada: 'GLOBAL',
      permiso_eliminar_sede: true,
    });
    await service.login('master@connexo.ec', 'maestra');
    expect(profiles.rows).toHaveLength(1);
  });

  describe('impersonate', () => {
    const admin = { sub: 'a', email: 'master@connexo.ec', role: 'SUPER_ADMIN' };

    it('el Super Admin recibe el perfil y el token de la cuenta', async () => {
      profiles.add(profile({ email: 'v1@connexo.ec', role: 'SELLER' }));
      const result = await service.impersonate(admin, ' V1@connexo.ec ');
      expect(result.user.email).toBe('v1@connexo.ec');
      expect(result.token).toBe('jwt');
    });

    it('otro rol no puede', async () => {
      profiles.add(profile({ email: 'v1@connexo.ec', role: 'SELLER' }));
      await expect(
        service.impersonate({ ...admin, role: 'DISTRIBUTOR' }, 'v1@connexo.ec'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('no entra como otro Super Admin ni a cuentas inexistentes', async () => {
      profiles.add(profile({ email: 'otro@connexo.ec', role: 'SUPER_ADMIN' }));
      await expect(
        service.impersonate(admin, 'otro@connexo.ec'),
      ).rejects.toThrow(ForbiddenException);
      await expect(service.impersonate(admin, 'nadie@x.com')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
