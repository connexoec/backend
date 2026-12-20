import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClientsEvents } from '../shared/clients.events.js';
import type { RowChangedEvent } from '../shared/row-changed.event.js';
import {
  CLIENT_PROFILES_REPOSITORY,
  DuplicateProfileValueError,
  type ProfileChanges,
  type ProfileRow,
  type ProfilesRepository,
} from './profiles.repository.js';

export const ProfileMessages = {
  notFound: 'Perfil no encontrado',
} as const;

/**
 * Perfiles públicos. Lectura abierta a todos (políticas public_read_profiles);
 * escritura solo del dueño sobre su propia fila (owner_update_profile).
 */
@Injectable()
export class ClientProfilesService {
  constructor(
    @Inject(CLIENT_PROFILES_REPOSITORY)
    private readonly profiles: ProfilesRepository,
    private readonly events: EventEmitter2,
  ) {}

  async getById(id: string): Promise<ProfileRow> {
    const profile = await this.profiles.findById(id);
    if (!profile) throw new NotFoundException(ProfileMessages.notFound);
    return profile;
  }

  /** Perfil público por su dirección (`/:username`). */
  async getByUsername(username: string): Promise<ProfileRow> {
    const profile = await this.profiles.findByUsername(username);
    if (!profile) throw new NotFoundException(ProfileMessages.notFound);
    return profile;
  }

  /** Otros perfiles con el mismo correo (sub-perfiles de un mismo dueño). */
  listByEmail(email: string) {
    return this.profiles.listByEmail(email);
  }

  /** `update(...).eq('id', user.id)` */
  async updateOwn(
    userId: string,
    changes: ProfileChanges,
  ): Promise<ProfileRow> {
    const updated = await this.guardDuplicates(() =>
      this.profiles.update(userId, changes),
    );
    if (!updated) throw new NotFoundException(ProfileMessages.notFound);
    await this.emitChanged(updated);
    return updated;
  }

  /** `upsert(payload)` de la propia fila. */
  async upsertOwn(userId: string, data: ProfileChanges): Promise<ProfileRow> {
    const row = await this.guardDuplicates(() =>
      this.profiles.upsert(userId, data),
    );
    await this.emitChanged(row);
    return row;
  }

  private async guardDuplicates<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof DuplicateProfileValueError)
        throw new ConflictException(error.message);
      throw error;
    }
  }

  private emitChanged(row: ProfileRow) {
    return this.events.emitAsync(ClientsEvents.RowChanged, {
      table: 'profiles',
      type: 'UPDATE',
      row,
    } satisfies RowChangedEvent);
  }
}
