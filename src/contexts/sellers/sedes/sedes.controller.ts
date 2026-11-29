import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { SellersAuth } from '../auth/sellers-auth.decorator.js';
import type { SellersPrincipal } from '../auth/sellers-principal.js';
import { SedesService } from './sedes.service.js';

const addSedeSchema = z.object({
  nombre_sede: z.string(),
  pais: z.string().nullish(),
});

@SellersAuth()
@Controller('sellers/sedes')
export class SedesController {
  constructor(private readonly sedes: SedesService) {}

  /** dataService.getSedes */
  @Get()
  list() {
    return this.sedes.list();
  }

  /** dataService.addSede */
  @Post()
  add(@Body({ schema: addSedeSchema }) body: z.infer<typeof addSedeSchema>) {
    return this.sedes.add(body);
  }

  /** dataService.deleteSede: el correo sale de la sesión, no del cliente. */
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: SellersPrincipal) {
    return this.sedes.remove(id, user.email);
  }
}
