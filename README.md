# Connexo Backend

Backend propio de Connexo en NestJS. Reemplaza a los dos proyectos Supabase
(apps `clients` y `sellers`) con paridad funcional: primero se migra, después se optimiza.

El análisis de la migración vive en `docs/private/` (no versionado).

## Stack

NestJS 12 (ESM) · Prisma 7 (adapter `pg`) · PostgreSQL 17 · Redis 7 · Zod · Vitest · Testcontainers · Docker.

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
cp .env.example .env
pnpm install                 # genera también los clientes Prisma
docker compose up -d postgres redis
pnpm start:dev
```

Si ya hay un Postgres o Redis local, cambia `POSTGRES_PORT` / `REDIS_PORT` en `.env`
y ajusta las URLs.

## Tests

```bash
pnpm test        # unitarios
pnpm test:e2e    # e2e: requiere Docker (levanta Postgres y Redis efímeros)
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
pnpm db:pull:clients   # introspecta la base clients → prisma/clients/schema.prisma
pnpm db:pull:sellers
pnpm db:generate
```
