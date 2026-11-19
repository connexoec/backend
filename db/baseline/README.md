# Baseline de esquema

Aquí se versiona el esquema **real** de los dos proyectos Supabase de origen, tal como
está en producción. Es la fuente de verdad de la migración: Prisma introspecta desde aquí
y los tests e2e restauran este esquema antes de correr.

```
db/baseline/
├─ clients/schema.sql   ← pg_dump --schema-only del proyecto clients
└─ sellers/schema.sql   ← pg_dump --schema-only del proyecto sellers
```

Reglas:

- Solo esquema. Los dumps con datos no se versionan (ver `.gitignore`).
- El backend **nunca** escribe en Supabase. Los dumps se generan desde fuera, con
  acceso de solo lectura.
- No se edita a mano: si cambia el origen, se vuelve a volcar.
