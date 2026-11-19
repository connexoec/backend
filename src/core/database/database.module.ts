import { Global, Module } from '@nestjs/common';
import { ClientsPrismaService } from './clients-prisma.service.js';
import { SellersPrismaService } from './sellers-prisma.service.js';

/**
 * Dos bases separadas, igual que los dos proyectos Supabase de origen.
 * Los repositorios de cada contexto inyectan solo la conexión que les toca.
 */
@Global()
@Module({
  providers: [ClientsPrismaService, SellersPrismaService],
  exports: [ClientsPrismaService, SellersPrismaService],
})
export class DatabaseModule {}
