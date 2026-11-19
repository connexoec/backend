import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma-clients/client.js';
import type { Env } from '../config/env.schema.js';
import type { Pingable } from '../health/pingable.js';

/** Conexión a la base del contexto "clients". */
@Injectable()
export class ClientsPrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy, Pingable
{
  constructor(config: ConfigService<Env, true>) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('CLIENTS_DATABASE_URL', { infer: true }),
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async ping(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }
}
