#!/usr/bin/env bash
# Copia los datos de sellers desde Supabase a la base propia.
#
#   SOURCE_URL  conexión de SOLO LECTURA a Supabase (rol readonly_user)
#   TARGET_URL  base propia, con las migraciones Prisma ya aplicadas
#
#   SOURCE_URL=... TARGET_URL=... scripts/import-sellers-from-supabase.sh
#
# - En Supabase solo se ejecuta SELECT, dentro de transacciones de solo lectura.
# - La base destino debe estar vacía: el script se niega a importar sobre datos.
# - `profiles.password` llega a `password_hash` y se hashea con
#   bcrypt aquí mismo, con la misma regla que la migración 20261129000100.
# - Ningún valor se imprime: solo los conteos por tabla.
set -euo pipefail

: "${SOURCE_URL:?Define SOURCE_URL (Supabase, solo lectura)}"
: "${TARGET_URL:?Define TARGET_URL (base propia)}"

# Tablas en orden de dependencias (profiles primero por las FK).
# formato: tabla|columnas destino|SELECT de origen
TABLES=(
  "profiles|id,created_at,full_name,email,password_hash,role,tier,tier_start_date,is_certified,wallet_balance,parent_id,sede_asignada,badges,avatar_url,ruc,terms_accepted_at,terms_version|SELECT id,created_at,full_name,email,password,role,tier,tier_start_date,is_certified,wallet_balance,parent_id,sede_asignada,badges,avatar_url,ruc,terms_accepted_at,terms_version FROM public.profiles"
  "sedes|id,created_at,nombre_sede,pais|SELECT id,created_at,nombre_sede,pais FROM public.sedes"
  "inventory|id,created_at,name,description,category,stock_quantity,unit_type,detail_packaging,price,sede_id|SELECT id,created_at,name,description,category,stock_quantity,unit_type,detail_packaging,price,sede_id FROM public.inventory"
  "academy_courses|id,title,type,url,duration,description,questions|SELECT id,title,type,url,duration,description,questions FROM public.academy_courses"
  "sales|id,created_at,seller_id,plan_type,amount,commission_earned,customer_name,customer_phone,customer_email,customer_company,customer_notes,status,sede_id,profile_type|SELECT id,created_at,seller_id,plan_type,amount,commission_earned,customer_name,customer_phone,customer_email,customer_company,customer_notes,status,sede_id,profile_type FROM public.sales"
  "inventory_requests|id,created_at,distributor_id,items,status,notes|SELECT id,created_at,distributor_id,items,status,notes FROM public.inventory_requests"
  "notifications|id,user_id,type,title,body,url,data,read,created_at|SELECT id,user_id,type,title,body,url,data,read,created_at FROM public.notifications"
  "push_subscriptions|id,user_id,endpoint,p256dh,auth,user_agent,created_at|SELECT id,user_id,endpoint,p256dh,auth,user_agent,created_at FROM public.push_subscriptions"
  "payouts|id,seller_id,period,concept,amount,status,invoice_number,paid_at,notes,created_at|SELECT id,seller_id,period,concept,amount,status,invoice_number,paid_at,notes,created_at FROM public.payouts"
)

psql_q() { psql "$1" -X -q -v ON_ERROR_STOP=1 -At "${@:2}"; }

existing=$(psql_q "$TARGET_URL" -c "SELECT (SELECT count(*) FROM public.profiles) + (SELECT count(*) FROM public.sales)")
if [ "$existing" != "0" ]; then
  echo "La base destino ya tiene datos (profiles + sales = $existing). Abortando." >&2
  exit 1
fi

echo "tabla | origen | destino"
for entry in "${TABLES[@]}"; do
  IFS='|' read -r table columns select <<<"$entry"
  psql_q "$SOURCE_URL" \
    -c "BEGIN TRANSACTION READ ONLY" \
    -c "\\copy ($select) TO STDOUT WITH (FORMAT binary)" \
    -c "COMMIT" |
    psql_q "$TARGET_URL" -c "\\copy public.$table ($columns) FROM STDIN WITH (FORMAT binary)" >/dev/null
  src=$(psql_q "$SOURCE_URL" -c "BEGIN TRANSACTION READ ONLY" -c "SELECT count(*) FROM public.$table" -c "COMMIT")
  dst=$(psql_q "$TARGET_URL" -c "SELECT count(*) FROM public.$table")
  echo "$table | $src | $dst"
  [ "$src" = "$dst" ] || { echo "Conteo distinto en $table" >&2; exit 1; }
done

hashed=$(psql_q "$TARGET_URL" -c "
  WITH upd AS (
    UPDATE public.profiles
    SET password_hash = crypt(btrim(password_hash), gen_salt('bf', 10))
    WHERE password_hash IS NOT NULL AND password_hash !~ '^\\\$2[aby]\\\$'
    RETURNING 1
  ) SELECT count(*) FROM upd")
echo "claves hasheadas: $hashed"
