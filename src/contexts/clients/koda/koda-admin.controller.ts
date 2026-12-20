import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsPrismaService } from '../../../core/database/clients-prisma.service.js';
import { RequirePlatformAdmin } from '../admin/platform-admin.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { KodaRepository, KodaRuleError } from './koda.repository.js';

const idParam = z.uuid();
const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(5000).optional(),
});
const countQuery = z.object({ estado: z.string().optional() });

/** RAISE EXCEPTION → 400 con el mensaje (como PostgREST con P0001). */
async function rule<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof KodaRuleError)
      throw new BadRequestException({ message: e.message, code: 'P0001' });
    throw e;
  }
}

/** Pestaña KODA del Super Admin (lectura: koda_prospectos: admin lee; RPC admin_koda_*). */
@RequirePlatformAdmin()
@Controller('clients/admin/koda')
export class KodaAdminController {
  constructor(
    private readonly db: ClientsPrismaService,
    private readonly repo: KodaRepository,
  ) {}

  @Get('prospectos')
  list(@Query({ schema: listQuery }) q: z.infer<typeof listQuery>) {
    return this.db.kodaProspecto.findMany({
      orderBy: { created_at: 'desc' },
      take: Math.min(q.limit ?? 1000, 5000),
    });
  }

  /** `.select('id', { count: 'exact', head: true }).eq('estado', …)` */
  @Get('prospectos/count')
  async count(@Query({ schema: countQuery }) q: z.infer<typeof countQuery>) {
    return {
      count: await this.db.kodaProspecto.count({
        where: q.estado ? { estado: q.estado } : {},
      }),
    };
  }

  @Get('rubros')
  rubros() {
    return this.db.kodaRubroPlantilla.findMany({
      select: { rubro: true, theme: true, nota: true },
      orderBy: { rubro: 'asc' },
    });
  }

  /** admin_koda_set_estado */
  @Post('prospectos/:id/estado')
  @HttpCode(200)
  estado(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: z.object({ estado: z.string().nullish() }) })
    body: { estado?: string | null },
  ) {
    return rule(() => this.repo.setEstadoAdmin(u.sub, id, body.estado ?? ''));
  }

  /** admin_koda_set_optout */
  @Post('prospectos/:id/optout')
  @HttpCode(200)
  optout(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: z.object({ value: z.boolean().nullish() }) })
    body: { value?: boolean | null },
  ) {
    return rule(() => this.repo.setOptOut(u.sub, id, body.value));
  }

  /** admin_koda_set_nota */
  @Post('prospectos/:id/nota')
  @HttpCode(200)
  nota(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: z.object({ nota: z.string().nullish() }) })
    body: { nota?: string | null },
  ) {
    return rule(() => this.repo.setNota(id, body.nota));
  }
}
