import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../../core/auth/current-user.decorator.js';
import { ClientsAuth } from '../auth/clients-auth.guard.js';
import type { ClientsPrincipal } from '../auth/clients-token.service.js';
import { GastroPurchasesService } from './gastro-purchases.service.js';
import {
  GastroClients,
  GastroInventoryItems,
  GastroOrders,
  GastroPurchases,
  GastroReservations,
  gastroSchemas,
} from './gastro.tables.js';

const idParam = z.uuid();
type Changes = Record<string, unknown>;
const ordersQuery = z.object({
  limit: z.coerce.number().int().min(1).max(5000).optional(),
});
const clientsQuery = z.object({ member_code: z.string().optional() });

/** Panel del restaurante: pedidos, reservas, club, inventario y compras. */
@ClientsAuth()
@Controller('clients/gastro')
export class GastroOwnerController {
  constructor(
    private readonly orders: GastroOrders,
    private readonly reservations: GastroReservations,
    private readonly clients: GastroClients,
    private readonly inventory: GastroInventoryItems,
    private readonly purchases: GastroPurchases,
    private readonly purchasesService: GastroPurchasesService,
  ) {}

  // ── Pedidos (orders) ──────────────────────────────────────────────────
  @Get('orders')
  listOrders(
    @CurrentUser() u: ClientsPrincipal,
    @Query({ schema: ordersQuery }) q: z.infer<typeof ordersQuery>,
  ) {
    return this.orders.list(u.sub, {}, { take: q.limit });
  }

  @Patch('orders/:id')
  updateOrder(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: gastroSchemas.orders }) body: Changes,
  ) {
    return this.orders.update(u.sub, id, body);
  }

  // ── Reservas ──────────────────────────────────────────────────────────
  @Get('reservations')
  listReservations(@CurrentUser() u: ClientsPrincipal) {
    return this.reservations.list(u.sub);
  }

  @Patch('reservations/:id')
  updateReservation(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: gastroSchemas.reservations }) body: Changes,
  ) {
    return this.reservations.update(u.sub, id, body);
  }

  @Delete('reservations/:id')
  @HttpCode(204)
  async removeReservation(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    await this.reservations.remove(u.sub, id);
  }

  // ── Club (gastro_clients) ─────────────────────────────────────────────
  @Get('clients')
  listClients(
    @CurrentUser() u: ClientsPrincipal,
    @Query({ schema: clientsQuery }) q: z.infer<typeof clientsQuery>,
  ) {
    return this.clients.list(
      u.sub,
      q.member_code ? { member_code: q.member_code } : {},
    );
  }

  @Post('clients')
  createClient(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: gastroSchemas.clients }) body: Changes,
  ) {
    return this.clients.create(u.sub, body);
  }

  @Patch('clients/:id')
  updateClient(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: gastroSchemas.clients }) body: Changes,
  ) {
    return this.clients.update(u.sub, id, body);
  }

  @Delete('clients/:id')
  @HttpCode(204)
  async removeClient(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    await this.clients.remove(u.sub, id);
  }

  // ── Inventario ────────────────────────────────────────────────────────
  @Get('inventory')
  listInventory(@CurrentUser() u: ClientsPrincipal) {
    return this.inventory.list(u.sub);
  }

  @Post('inventory')
  createItem(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: gastroSchemas.inventory }) body: Changes,
  ) {
    return this.inventory.create(u.sub, body);
  }

  @Patch('inventory/:id')
  updateItem(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: gastroSchemas.inventory }) body: Changes,
  ) {
    return this.inventory.update(u.sub, id, body);
  }

  @Delete('inventory/:id')
  @HttpCode(204)
  async removeItem(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    await this.inventory.remove(u.sub, id);
  }

  // ── Compras a proveedores ─────────────────────────────────────────────
  @Get('purchases')
  listPurchases(@CurrentUser() u: ClientsPrincipal) {
    return this.purchases.list(u.sub);
  }

  @Post('purchases')
  createPurchase(
    @CurrentUser() u: ClientsPrincipal,
    @Body({ schema: gastroSchemas.purchases }) body: Changes,
  ) {
    return this.purchases.create(u.sub, body);
  }

  @Patch('purchases/:id')
  updatePurchase(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: gastroSchemas.purchases }) body: Changes,
  ) {
    return this.purchases.update(u.sub, id, body);
  }

  @Delete('purchases/:id')
  @HttpCode(204)
  async removePurchase(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    await this.purchases.remove(u.sub, id);
  }

  /** receive_gastro_purchase */
  @Post('purchases/:id/receive')
  @HttpCode(200)
  receive(
    @CurrentUser() u: ClientsPrincipal,
    @Param('id', { schema: idParam }) id: string,
  ) {
    return this.purchasesService.receive(u.sub, id);
  }
}
