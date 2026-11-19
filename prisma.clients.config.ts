import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// `prisma generate` no necesita conexión: la URL solo es obligatoria para
// comandos que tocan la base (db pull, migrate). Por eso no se usa env(), que
// fallaría en el build de Docker.
export default defineConfig({
  schema: 'prisma/clients/schema.prisma',
  migrations: { path: 'prisma/clients/migrations' },
  datasource: { url: process.env.CLIENTS_DATABASE_URL ?? '' },
});
