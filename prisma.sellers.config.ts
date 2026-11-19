import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// `prisma generate` no necesita conexión: la URL solo es obligatoria para
// comandos que tocan la base (db pull, migrate). Por eso no se usa env(), que
// fallaría en el build de Docker.
export default defineConfig({
  schema: 'prisma/sellers/schema.prisma',
  migrations: { path: 'prisma/sellers/migrations' },
  datasource: { url: process.env.SELLERS_DATABASE_URL ?? '' },
});
