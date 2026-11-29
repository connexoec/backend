# API de sellers

Reemplaza al proyecto Supabase de la app de vendedores. Cada endpoint corresponde a un método de
`sellers/src/services/dataService.js` (o de `lib/push.js`). Todas las rutas exigen
`Authorization: Bearer <token>`, salvo el login.

## Endpoints

| Método del frontend | Endpoint |
|---|---|
| `login` | `POST /sellers/auth/login` → `{ user, token }` |
| `getProfile` | `GET /sellers/profiles/:id` (404 si no existe: el frontend cierra la sesión) |
| `getAllProfiles` | `GET /sellers/profiles` |
| `updateProfile` | `PATCH /sellers/profiles/:id` (una `password` nueva se guarda hasheada) |
| `deleteTeamMember` | `DELETE /sellers/profiles/:id` |
| `certifyUser` | `POST /sellers/profiles/:id/certify` |
| `getTeam` | `GET /sellers/profiles/:id/team` |
| `addTeamMember` | `POST /sellers/profiles/:id/team` |
| `getUserBadges` / `saveUserBadges` | `GET` / `PUT /sellers/profiles/:id/badges` |
| `getMetrics` (calcMetrics) | `GET /sellers/profiles/:id/metrics` |
| `registerSale` | `POST /sellers/sales` |
| `getSales` | `GET /sellers/sales?sellerId&desde` |
| `countSales` | `GET /sellers/sales/count?sellerId` |
| `getSalesForTeam` | `GET /sellers/sales/team?userId&role&desde` |
| `countSalesForTeam` | `GET /sellers/sales/team/count?userId&role` |
| `updateSale` | `PATCH /sellers/sales/:id` |
| `deleteSale` | `DELETE /sellers/sales/:id?userId` |
| `getNotifications` | `GET /sellers/notifications?userId&limit` |
| `notify` | `POST /sellers/notifications` → `{ notification }` (`null` si `dedupeKey` ya existía) |
| `notifySuperAdmins` | `POST /sellers/notifications/super-admins` → `{ count }` |
| `markNotificationsRead` | `POST /sellers/notifications/read` |
| `getInventory` | `GET /sellers/inventory?sede` |
| `addInventoryItem` | `POST /sellers/inventory` |
| `editInventoryItem` | `PATCH /sellers/inventory/:id` |
| `deleteInventoryItem` | `DELETE /sellers/inventory/:id` |
| `updateInventoryStock` | `POST /sellers/inventory/:id/stock` |
| `createInventoryRequest` | `POST /sellers/inventory-requests` |
| `getInventoryRequests` | `GET /sellers/inventory-requests?distributorId` |
| `updateRequestStatus` | `PATCH /sellers/inventory-requests/:id/status` |
| `getSedes` / `addSede` | `GET` / `POST /sellers/sedes` |
| `deleteSede` | `DELETE /sellers/sedes/:id` (solo el admin maestro) |
| `getAcademyCourses` / `saveAcademyCourses` | `GET` / `PUT /sellers/academy/courses` |
| `purgeAllData` | `POST /sellers/admin/purge` |
| `seedCompleteScenario` | `POST /sellers/admin/seed-scenario` |
| `push.js` enablePush | `PUT /sellers/push-subscriptions` |
| `push.js` disablePush / llave vieja | `DELETE /sellers/push-subscriptions?endpoint&userId` |
| `push.js` isPushActive | `GET /sellers/push-subscriptions/exists?userId&endpoint` |
| Realtime (`postgres_changes` en notifications) | Socket.IO, namespace `/sellers`, `auth: { token }`, evento `notification` |

No se migraron los métodos que la interfaz no usaba: `seedTestData`, `seedTestDataAnnual`,
`registerSedeAdmin` y `editSede`.

## Qué reemplaza a cada pieza de Supabase

| Supabase | Backend |
|---|---|
| Tablas + PostgREST | Prisma 7, migración `20261129000000_init` (esquema idéntico, verificado columna por columna) |
| Autenticación contra `profiles` | `LoginService` en el servidor, bcrypt, JWT |
| Columna `profiles.password` | Migración `20261129000100_hash_passwords` (columna `password_hash`, bcrypt) |
| Trigger `trg_notify_new_sale` | `DomainNotificationsListener.onSaleCreated` |
| Trigger `trg_notify_stock_request` / `trg_notify_stock_status` | `DomainNotificationsListener` |
| Trigger `trg_trim_notifications` | `PrismaNotificationsRepository.create` (conserva 100 por usuario) |
| Trigger pg_net `trg_notifications_push` + Edge Function `sendPush` | Cola BullMQ `sellers-push` + `PushDeliveryService` |
| Supabase Realtime | `NotificationsGateway` (Socket.IO con adaptador Redis) |
| Credenciales del admin maestro | `SELLERS_MASTER_ADMIN_*` en el servidor |

## Diferencias de comportamiento (deliberadas)

- **Las rutas exigen sesión** (JWT). El usuario de la app no lo nota, porque siempre operaba logueado.
- **Las sesiones guardadas antes de la migración no tienen token**, así que esas personas tienen que volver a entrar una vez.
- **El login sin conexión ya no funciona**: la verificación de la clave ocurre solo en el servidor.
- **`deleteSede` toma el correo de la sesión**, no del parámetro que manda el cliente.
- **La billetera se actualiza con incrementos atómicos.** Para una sola persona el resultado es el mismo que antes, pero ya no hay pérdidas por concurrencia.
- **Errores:** el servidor responde `{ statusCode, message }` con los mismos textos que mostraba la app.

## Despliegue

1. Configurar las variables `SELLERS_*`, `TZ=America/Guayaquil` y `CORS_ORIGINS` (dominio de la app de vendedores). Ver `.env.example`.
2. `docker compose up -d --build`. El servicio `migrate` aplica las migraciones antes de que arranque la API.
3. Copiar los datos desde Supabase (solo lectura):
   ```bash
   SOURCE_URL=<supabase readonly_user> TARGET_URL=<base propia> scripts/import-sellers-from-supabase.sh
   ```
4. En Vercel (app sellers): `VITE_API_URL=<url del backend>`. Borrar las variables `VITE_SUPABASE_*` y las credenciales de admin que queden en el frontend.
5. Las llaves VAPID deben ser las mismas que usaba la Edge Function `sendPush`, porque si no los dispositivos ya suscritos dejan de recibir avisos.
