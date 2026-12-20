# Connexo Backend

Backend propio de Connexo en NestJS. Reemplaza a los dos proyectos Supabase
(apps `clients` y `sellers`) con paridad funcional: primero se migra, después se optimiza.

API de sellers: [`docs/SELLERS_API.md`](docs/SELLERS_API.md). El análisis de la migración, el
progreso y las notas de seguridad viven en `docs/private/` (no versionado).

## Secretos

- Ningún secreto se versiona. La configuración se lee del entorno y se valida con Zod
  al arrancar (`src/core/config`). `.env.example` es la única plantilla en git.
- Cualquier variable puede llegar como archivo: `VAR_FILE=/run/secrets/var` (Docker o
  Kubernetes secrets). Si `VAR` también está definida, gana `VAR`.
- `.gitignore` excluye `.env*`, llaves y certificados, `secrets/`, los volcados de
  Supabase (`db/baseline/*`) y `docs/private/`.

## Stack

NestJS 12 (ESM) · Prisma 7 (adapter `pg`) · PostgreSQL 17 · Redis 7 (BullMQ, Socket.IO) · S3 compatible (RustFS en local) · Zod · JWT · Vitest · Testcontainers · Docker.

## Estructura

```
src/
├─ main.ts / bootstrap.ts   arranque y configuración HTTP compartida con los tests
├─ core/                    infraestructura transversal
│  ├─ config/               variables de entorno validadas con Zod
│  ├─ database/             una conexión Prisma por contexto (clients, sellers)
│  ├─ redis/
│  └─ health/               /health (readiness) y /health/live (liveness)
├─ contexts/
│  ├─ clients/              módulos de dominio de la app clients
│  └─ sellers/              módulos de dominio de la app sellers
└─ generated/               clientes Prisma (generados, no versionados)
prisma/{clients,sellers}/   esquemas Prisma
db/baseline/                esquema real volcado de Supabase
test/                       e2e con Postgres y Redis reales (testcontainers)
```

Cada módulo de dominio sigue `controller → service → repository (interfaz)`;
los servicios dependen de interfaces, no de Prisma.

## Desarrollo

```bash
cp .env.example .env          # y completa cada <...>
pnpm install                 # genera también los clientes Prisma
docker compose up -d postgres redis s3
pnpm start:dev
```

Si ya hay un Postgres o Redis local, cambia `POSTGRES_PORT` / `REDIS_PORT` en `.env`
y ajusta las URLs.

## Tests

```bash
pnpm test        # unitarios
pnpm test:e2e    # e2e: requiere Docker (levanta Postgres, Redis y S3 efímeros)
pnpm test:cov
```

## Docker

```bash
docker compose up -d --build
curl localhost:3000/health
```

La imagen es multi-stage, corre como usuario `node` y expone healthcheck en `/health/live`.

## Base de datos

```bash
npx prisma migrate deploy --config prisma.sellers.config.ts   # aplica las migraciones de sellers
pnpm db:generate                                              # regenera los clientes Prisma
pnpm db:pull:clients                                          # introspección (fase clients)
```

Importar los datos de sellers desde Supabase (solo lectura):

```bash
SOURCE_URL=<supabase readonly_user> TARGET_URL=<base propia> scripts/import-sellers-from-supabase.sh
```
