import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { MasterAdminPolicy } from '../shared/master-admin.policy.js';
import { SEDES_REPOSITORY, type SedesRepository } from './sedes.repository.js';

/** Sedes (antes dataService.getSedes/addSede/deleteSede). */
@Injectable()
export class SedesService {
  constructor(
    @Inject(SEDES_REPOSITORY) private readonly sedes: SedesRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly master: MasterAdminPolicy,
  ) {}

  list() {
    return this.sedes.list();
  }

  add(input: { nombre_sede: string; pais?: string | null }) {
    return this.sedes.create({
      nombre_sede: input.nombre_sede,
      pais: input.pais ?? null,
      created_at: this.clock.now(),
    });
  }

  /** Solo el Master Admin puede eliminar sedes. */
  async remove(id: string, requesterEmail: string | null): Promise<true> {
    if (!this.master.isMaster(requesterEmail)) {
      throw new ForbiddenException(
        'Validación de Seguridad: Solo el Master Admin posee privilegios para eliminar sedes.',
      );
    }
    await this.sedes.delete(id);
    return true;
  }
}
