import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  FakeHasher,
  FixedClock,
  InMemoryProfilesRepository,
  profile,
} from '../testing/in-memory.js';
import { ProfilesService } from './profiles.service.js';

/** Paridad con dataService.addTeamMember / updateProfile. */
describe('ProfilesService', () => {
  const clock = new FixedClock(new Date('2026-11-20T15:00:00Z'));
  let profiles: InMemoryProfilesRepository;
  let service: ProfilesService;

  beforeEach(() => {
    profiles = new InMemoryProfilesRepository();
    service = new ProfilesService(profiles, new FakeHasher(), clock);
  });

  describe('addTeamMember', () => {
    it('normaliza el correo, hashea la clave temporal y hereda la sede del padre', async () => {
      const parent = profile({ sede_asignada: 'sede-x' });
      profiles.add(parent);
      const member = await service.addTeamMember(parent.id, {
        name: 'Ana',
        email: ' Ana@X.com ',
      });
      expect(member).toMatchObject({
        full_name: 'Ana',
        email: 'ana@x.com',
        role: 'SELLER',
        is_certified: false,
        wallet_balance: 0,
        parent_id: parent.id,
        sede_asignada: 'sede-x',
        tier_start_date: null,
      });
      expect(profiles.get(member.id)!.password_hash).toBe('hash:connexo123');
    });

    it.each([
      ['GLOBAL', 'luis@connexo.ec', 'sede-ec-1'],
      ['null', 'vero@connexo.ec', 'sede-ve-1'],
    ])(
      'sede del padre %s no se hereda: se decide por el correo',
      async (sede, email, expected) => {
        const parent = profile({ sede_asignada: sede });
        profiles.add(parent);
        expect(
          (await service.addTeamMember(parent.id, { email })).sede_asignada,
        ).toBe(expected);
      },
    );

    it('con tier fija la fecha de inicio del nivel', async () => {
      const m = await service.addTeamMember(null, {
        email: 'a@b.c',
        tier: 'D1',
      });
      expect(m.tier_start_date).toEqual(clock.now());
    });

    it('correo duplicado → mensaje original', async () => {
      profiles.add(profile({ email: 'dup@x.com' }));
      await expect(
        service.addTeamMember(null, { email: 'DUP@x.com' }),
      ).rejects.toThrow(
        new ConflictException('Ya existe una cuenta con el correo dup@x.com.'),
      );
    });
  });

  describe('update', () => {
    it('normaliza el correo y hashea una clave nueva', async () => {
      const p = profile();
      profiles.add(p);
      await service.update(p.id, { email: ' NUEVO@x.com', password: 'abc' });
      expect(profiles.get(p.id)).toMatchObject({
        email: 'nuevo@x.com',
        password_hash: 'hash:abc',
      });
    });

    it('correo de otro usuario → mensaje original', async () => {
      const a = profile({ email: 'a@x.com' });
      const b = profile();
      profiles.add(a, b);
      await expect(service.update(b.id, { email: 'a@x.com' })).rejects.toThrow(
        new ConflictException(
          'Ese correo ya está registrado por otro usuario.',
        ),
      );
    });

    it('perfil inexistente → 404', async () => {
      await expect(
        service.update('nope', { full_name: 'x' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
