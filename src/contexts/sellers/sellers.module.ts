import { Module } from '@nestjs/common';
import { AcademyModule } from './academy/academy.module.js';
import { AdminModule } from './admin/admin.module.js';
import { LoginModule } from './auth/login.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PayoutsModule } from './payouts/payouts.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { PushModule } from './push/push.module.js';
import { SalesModule } from './sales/sales.module.js';
import { SedesModule } from './sedes/sedes.module.js';

/**
 * Contexto "sellers": reemplaza al proyecto Supabase de la app de vendedores.
 * Todas sus rutas viven bajo /sellers y exigen el JWT de sellers (salvo el login).
 */
@Module({
  imports: [
    LoginModule,
    ProfilesModule,
    SalesModule,
    NotificationsModule,
    PayoutsModule,
    PushModule,
    InventoryModule,
    SedesModule,
    AcademyModule,
    AdminModule,
  ],
})
export class SellersModule {}
