# Baseline de esquema

Aquí se guarda, **solo en local y fuera de git**, el esquema **real** de los dos proyectos Supabase de origen, tal como
está en producción. Es la fuente de verdad de la migración: las migraciones Prisma lo replican
y se comparan contra él antes de darlas por buenas.

```
db/baseline/
├─ clients/schema.sql   ← pg_dump --schema-only del proyecto clients
└─ sellers/schema.sql   ← pg_dump --schema-only del proyecto sellers
```

Reglas:

- Nada de esta carpeta se versiona salvo este README (ver `.gitignore`): el esquema y
  las Edge Functions describen la seguridad de producción.
- Para regenerarlo: `pg_dump "$URL" --schema-only --no-owner --schema=public -f db/baseline/<contexto>/schema.sql`
  con un rol de solo lectura.
- El backend **nunca** escribe en Supabase. Los dumps se generan desde fuera, con
  acceso de solo lectura.
- No se edita a mano: si cambia el origen, se vuelve a volcar.
