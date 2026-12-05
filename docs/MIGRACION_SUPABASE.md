# Plan de migración — Tábora Reviews a Supabase

**Estado:** base nueva vacía; se aprobó reiniciar Reviews sin importar datos de D1.  
**Proyecto:** `tabora-reviews` · `nufzevuflnunipemqwbo`  
**Región:** São Paulo (`sa-east-1`) · PostgreSQL 17  
**Repositorio:** `fffeide/t-bora-reviews`

## Objetivo

Construir Tábora Reviews sobre Supabase desde cero. No se migran usuarios, comercios, carteles, escaneos, invitaciones, sesiones ni ningún otro dato de D1. La aplicación nueva comienza con la base vacía y el alta de cuentas desde cero.

## Arquitectura objetivo

- **Supabase PostgreSQL:** fuente de verdad para usuarios, organizaciones, membresías, carteles, escaneos, equipos, invitaciones, métricas y auditoría.
- **Supabase Auth:** OTP por email y sesiones. Resend será el SMTP transaccional.
- **Cloudflare Worker:** se conserva inicialmente como API/edge adapter y como redirección pública de `r.tabora.ar`. No se cambian los códigos cortos ni DNS en esta fase.
- **D1:** queda como sistema anterior, sin importar sus datos. No se modifica ni elimina durante el desarrollo. La transición de tráfico se hará únicamente después de validar la aplicación nueva.
- **Google Business Profile:** OAuth y refresh tokens permanecen exclusivamente en operaciones server-side; nunca se exponen al cliente.

## Decisiones de modelado

- Los IDs de negocio se generan nuevos en Supabase. No se preservan IDs ni códigos cortos de D1, porque no se importan carteles ni organizaciones.
- Las identidades nuevas usan UUID de Supabase Auth. No se vinculan con usuarios antiguos ni se utiliza `profiles.legacy_user_id` para importar cuentas.
- Las membresías son por usuario + tenant, permitiendo varios espacios de trabajo por cuenta.
- El esquema incluye solo Reviews. No se crean `marketplace_listings`, `wholesale_orders` ni tablas de Mercado Tábora.
- Los desafíos OTP, sesiones, magic links y rate limits propios de D1 no se copian como tablas de negocio: se reemplazan gradualmente por Supabase Auth y controles de abuso en el Worker/KV.
- Cada cuenta se registra y verifica de nuevo con Supabase Auth. Los roles y espacios de trabajo se crean desde el alta nueva o desde herramientas internas autorizadas.

## Correspondencia histórica (referencia técnica; no implica importación)

La siguiente tabla solo sirve para trasladar la lógica del código y comprender el esquema anterior. **No se copiarán filas de ninguna de estas tablas.**



| D1 actual | Supabase |
|---|---|
| `users` | `auth.users` + `public.profiles` |
| `memberships` | `public.memberships` |
| `tenants` | `public.tenants` |
| `cartels` | `public.cartels` |
| `scans` | `public.scans` |
| `business_staff` | `public.business_staff` |
| `tenant_invitations` | `public.tenant_invitations` |
| `business_alerts` | `public.business_alerts` |
| `business_report_settings` | `public.business_report_settings` |
| `google_oauth_states` | `public.google_oauth_states` |
| `google_business_connections` | `public.google_business_connections` (solo servidor) |
| `google_review_metrics` | `public.google_review_metrics` |
| `platform_audit_logs` | `public.platform_audit_logs` |
| `privacy_deletion_audit` | `public.privacy_deletion_audit` |


## Estado observado de D1 de producción (solo lectura)

Inspección de `tabora-reviews-db` realizada el 2026-12-04. Se consultó `sqlite_master`, `d1_migrations` y conteos agregados; no se modificó ninguna fila.

- Migraciones registradas: `0001` a `0020`; `0021_tenant_business_profile_fields` y `0022_user_onboarding_state` no aparecen aplicadas.
- Conteos actuales: 3 usuarios, 3 tenants (2 comercios y 1 fabricante), 3 memberships, 3 carteles, 2 escaneos, 20 invitaciones, 1 alerta.
- También: 0 business_staff, 0 configuraciones de reportes, 0 conexiones Google, 0 métricas Google, 0 registros de auditoría de plataforma y 0 registros de auditoría de borrado.
- Autenticación efímera: 1 sesión, 17 desafíos OTP, 0 magic links y 0 rate-limit rows. No se migrarán sesiones ni desafíos OTP; el corte requerirá volver a iniciar sesión con Supabase Auth.
- Invitaciones: 18 no usadas y no revocadas; 5 de esas ya vencieron al momento de la consulta. El proceso de datos debe conservar estado y fechas, pero no reactivar invitaciones vencidas.
- Integridad: cero memberships huérfanas, cero carteles sin tenant/comercio, cero escaneos sin cartel, cero invitaciones sin creador/tenant, cero carteles sin lineage y cero referencias de staff inexistentes.
- Los 3 IDs de usuario tienen formato UUID, pero no se presupone que Auth permita fijar esos IDs mediante el flujo público de creación. La tabla `profiles.legacy_user_id` conserva el vínculo sin acoplarse a detalles internos de Auth.

La API de listado de D1 reportó metadatos de `num_tables=0`, pero la consulta directa a `sqlite_master` confirmó el esquema y las tablas existentes. Para esta auditoría se tomó como fuente el resultado directo de SQL.

## Migraciones aplicadas al proyecto nuevo

El historial remoto de Supabase y los nombres locales de los archivos deben coincidir exactamente para que un futuro `supabase db push` no intente repetir DDL ya aplicado. Se sincronizaron los archivos con las versiones registradas en Supabase:

1. `20261204014718_initial_reviews_schema`: 14 tablas, claves, índices, trigger de perfil y políticas RLS.
2. `20261204014828_harden_column_permissions`: permisos por columna; credenciales Google solo server-side; IDs y propiedad de carteles inmutables.
3. `20261204015230_secure_auth_trigger_and_index_foreign_keys`: elimina ejecución RPC del trigger de Auth y agrega índices de claves foráneas.
4. `20261204015417_tighten_server_only_table_permissions`: limita escrituras de perfiles, memberships, OAuth, métricas, auditoría, escaneos y alertas al servidor o a columnas explícitas.
5. `20261204015427_expose_reviews_data_api_schema`: expone `public`, `storage` y `graphql_public` en PostgREST; `private` sigue fuera del API.
6. `20261204015515_align_rls_with_product_roles`: restringe alta de carteles y cambio de destino al titular, valida roles de invitación por tipo de tenant y permite a plataforma consultar perfiles.
7. `20261204015551_merge_profile_select_policy`: combina la lectura de perfiles propios y de plataforma en una sola política.
8. `20261204204746_bootstrap_verified_initial_tenant`: RPC transaccional para crear el primer tenant y membership solo después de verificar el email; ejecutable únicamente por `service_role`.
9. `20261204223905_supabase_tenant_invitations`: RPC atómico para consumir invitaciones de equipo y crear membership; bloquea usos repetidos, verifica email y solo es ejecutable por `service_role`.
10. `20261204230213_accept_manufacturer_business_invitation`: RPC atómico para aceptar invitaciones fabricante→comercio, crear/reutilizar el tenant de negocio, vincularlo y emitir el primer cartel; solo `service_role`.
11. `20261205000255_cartels_server_only_mutations`: elimina escrituras directas de `authenticated` sobre carteles; las mutaciones quedan exclusivamente en el Worker mediante `service_role`, después de validar identidad, rol y tenant.
12. `20261205010953_supabase_cartel_scan_operations`: agrega RPC server-only para registrar interacciones reales, generar una única alerta de primera interacción y consultar métricas agregadas por comercio/linaje.
13. `20261205011005_replace_cartel_atomic`: reemplazo transaccional de carteles; conserva el short code físico en el nuevo cartel y archiva el anterior.
14. `20261205011325_fix_replace_cartel_actor_validation`: valida dentro de la RPC la membership explícita del usuario que autorizó el Worker, sin depender de `auth.uid()` dentro de una llamada `service_role`.
15. `20261205011504_drop_unscoped_replace_cartel`: elimina la sobrecarga de reemplazo sin validación explícita del actor; queda disponible solo la RPC ligada a usuario, rol y tenant.
16. `20261205013000_business_staff_server_only_mutations`: revoca INSERT/UPDATE/DELETE directos de `business_staff` a `authenticated`; la administración del equipo queda en el Worker.
16. `20261205012140_business_staff_server_only_mutations`: retira escrituras directas de `authenticated` sobre `business_staff`; las altas, cambios y bajas quedan reservadas al Worker.

Validación posterior:
- 14/14 tablas con RLS habilitado.
- 22 políticas RLS instaladas después de retirar las dos políticas de escritura directa de carteles; las tablas expuestas mantienen RLS.
- PostgREST tiene expuestos los esquemas estándar; `private` no está expuesto. Las tablas siguen protegidas por grants mínimos y RLS.
- `anon` no puede leer carteles ni ejecutar el trigger de perfiles.
- `authenticated` no puede leer refresh tokens de Google.
- `authenticated` no puede cambiar planes, códigos cortos ni el estado de verificación de email.
- Los carteles son de solo lectura para `authenticated`: no puede insertar, actualizar ni borrar; el Worker realiza mutaciones con `service_role` tras autorización explícita. Se verificó `SELECT=true`, `INSERT/UPDATE/DELETE=false` para `authenticated` y `INSERT/UPDATE=true` para `service_role`.
- Puede editar su propio nombre visible.
- `authenticated` no puede insertar ni modificar memberships, escribir escaneos, crear auditorías ni acceder a estados OAuth; esas operaciones quedan en el servidor.
- `business_alerts` permite al cliente solo lectura y marcar `read_at`; las altas quedan en servidor.
- Supabase Security Advisor: sin hallazgos de seguridad ni warnings de performance; quedan avisos informativos de índices sin uso porque el staging todavía no tiene datos.

## Pruebas RLS ejecutadas en staging

Se ejecutaron pruebas transaccionales con usuarios y datos sintéticos; cada prueba terminó con `ROLLBACK`, por lo que no dejó filas de prueba persistidas:

| Actor | Carteles visibles | Escaneos visibles | Tenants visibles | Resultado |
|---|---:|---:|---:|---|
| Comercio A | 1 (solo A) | 1 (solo A) | 1 | Correcto |
| Comercio B | 1 (solo B) | 1 (solo B) | 1 | Correcto |
| Fabricante sin comercios vinculados | 0 | 0 | 1 | Correcto |
| Fabricante con comercio A vinculado | 1 (cartel asignado) | 0 | 2 (fabricante + comercio vinculado) | Correcto |

Esto confirma el aislamiento básico entre comercios y que el fabricante puede ver sus carteles vinculados sin acceder a los escaneos privados del comercio. También se ejecutó una prueba transaccional de escritura: `authenticated` no pudo elevar su membresía a `platform_admin` ni insertar escaneos; sí pudo cambiar su propio `display_name` y el titular pudo cambiar el destino de Google de su cartel. La transacción se revirtió y se verificó que no quedaron usuarios, tenants ni carteles de prueba. No reemplaza todavía pruebas de invitaciones, staff, alertas, Google OAuth ni recorridos E2E.

## Adaptador de Worker preparado (todavía inactivo)

- Se agregó `worker/supabase.ts` con llamadas server-side para crear usuarios Auth sin verificar, OTP, verificación, refresh, validación de usuario, bootstrap transaccional del tenant inicial y PostgREST.
- El adaptador distingue las llamadas con access token de usuario (sujetas a RLS) de las llamadas service-role (solo servidor).
- La función `public.bootstrap_initial_tenant` valida que el usuario exista en `auth.users`, tenga `email_confirmed_at` y use el mismo email; bloquea ejecuciones concurrentes por usuario y crea tenant + membership en una sola transacción.
- Se verificó que `anon` y `authenticated` no pueden ejecutar los RPC server-only; `service_role` sí. La base sigue vacía.
- `worker/supabase-auth-session.ts` agrega cookie cifrada AES-GCM y refresh rotativo; el dominio de cookie ahora es configurable para separar staging de producción.
- `worker/supabase-auth.ts` implementa registro, OTP, verificación, bootstrap del primer tenant, `/api/me`, logout, listado/cambio de tenant, onboarding e invitaciones de equipo/fabricante. Usa KV solo para rate limits y desafíos temporales; no lee ni escribe D1.
- `worker/index.ts` registra el interceptor Supabase antes de las rutas D1. Solo se activa con `SUPABASE_AUTH_ENABLED=true`; si está apagado, las rutas antiguas siguen funcionando. Si está encendido, las rutas auth aún no migradas fallan cerradas con 503 y no caen en D1.
- El frontend conserva el contrato HTTP actual; se amplió el normalizador de roles para aceptar `manufacturer_staff` y `manufacturer_viewer`.
- Se agregaron comprobaciones estáticas para OTP, sesiones, tenant switching, bandera de activación y ausencia de referencias a D1 en el nuevo módulo.
- Se agregó `worker/supabase-reviews.ts` para listar, crear, consultar, editar, retirar, probar y reemplazar carteles; listar carteles de fabricante sin métricas privadas; registrar escaneos de prueba y redirigir QR/NFC por short code. También migra `/api/business/summary` y `/api/manufacturer/summary` con el contrato esperado por el frontend. También migra los resúmenes de actividad del comercio y las métricas agregadas de red del fabricante.
- El módulo mantiene `https://r.tabora.ar/<shortCode>?via=qr|nfc`, valida destinos HTTPS oficiales de Google y registra únicamente interacciones reales mediante `rpc/record_cartel_scan`; las pruebas se marcan `is_test=true`. La RPC registra una alerta única de primera interacción. No registra dispositivo ni ubicación ni afirma que se haya publicado una reseña.
- El reemplazo usa la RPC transaccional `replace_cartel`: conserva el código impreso en el nuevo cartel y mantiene el historial por linaje. La RPC valida membership, usuario, tenant y rol. Fabricantes solo reciben métricas de red agregadas y metadatos de carteles, nunca métricas privadas de comercios individuales.
- Las rutas se activan por separado con `SUPABASE_REVIEWS_ENABLED=true` y requieren `SUPABASE_AUTH_ENABLED=true`; ambas banderas siguen apagadas en producción. No se tocó DNS, D1 ni el Worker desplegado.
- Las métricas del fabricante son agregadas por red: no incluyen conteos, tendencias ni detalle de escaneos por comercio; `topCartel` se devuelve vacío para no exponer actividad privada. Las métricas del comercio sí incluyen detalle de sus propios carteles.
- Se migraron alertas del comercio, gestión de colaboradores, reportes históricos, vista previa semanal y preferencias de envío a Supabase. Los cambios de staff quedan en el Worker y los enlaces de staff siguen atribuyendo escaneos a colaboradores activos.
- Todavía faltan alertas de fabricante, programación/envío efectivo de reportes, tareas de retención/limpieza, Google OAuth y otras APIs de negocio. No se habilitó `SUPABASE_REVIEWS_ENABLED` ni se modificó la redirección productiva.
- El flujo sigue inactivo: no se configuraron secretos, SMTP, dominios ni despliegues. El login D1 continúa siendo el único flujo activo.

## Etapas pendientes

La migración `tighten_server_only_table_permissions` quedó aplicada y su SQL está versionado en `supabase/migrations/20261204015417_tighten_server_only_table_permissions.sql`. Se verificaron los grants efectivos después de aplicarla; la base continúa vacía.

### 1. Inventario y reconciliación
No aplica al reinicio limpio. No se harán snapshots para importación, exportaciones, checksums ni reconciliación de filas de D1. D1 solo se conserva intacta como referencia del sistema anterior mientras se desarrolla y valida la nueva aplicación.

### 2. Autenticación

**Bloqueo operativo:** el proyecto todavía no tiene SMTP personalizado configurado. El SMTP compartido de Supabase solo entrega a direcciones autorizadas del equipo y no sirve para usuarios reales. Antes de probar OTP hay que cargar una API key SMTP de Resend desde el Dashboard, sin compartirla por chat ni guardarla en GitHub. Referencia: https://supabase.com/docs/guides/auth/auth-smtp.

El repositorio contiene `worker/supabase.ts` para OTP, verificación, refresh, validación de usuario, cierre de sesión, creación/eliminación de usuarios no verificados y PostgREST. `worker/supabase-auth-session.ts` cifra la sesión con AES-GCM y la guarda en cookie `HttpOnly`, `Secure` fuera de desarrollo local y `SameSite=Lax`; rota refresh tokens y valida identidad contra Supabase Auth. `worker/supabase-auth.ts` implementa el contrato de registro/login por OTP, `/api/me`, logout, listado/cambio de tenant y onboarding. El interceptor se registra antes de las rutas D1 y queda apagado salvo `SUPABASE_AUTH_ENABLED=true`. La administración de invitaciones de equipo y fabricante ya está implementada en la rama. Las invitaciones de equipo aceptan OTP email-first con desafío temporal ligado al hash del token y al ID de usuario. Las invitaciones de fabricante duran 30 días y, tras verificar el correo o desde la sesión de un titular existente, el RPC crea/reutiliza el comercio, lo vincula al fabricante y genera su primer cartel en una transacción. Siguen pendientes magic links y el resto de la API. Esas variantes deben permanecer bloqueadas hasta su migración; al activar el flag no deben hacer fallback a D1.
- Configurar SMTP personalizado de Resend en Supabase Auth y OTP de 6 dígitos.
- Configurar URL de sitio, redirects y Google OAuth callback.
- Crear el secreto `SUPABASE_SESSION_SECRET` en Cloudflare Worker (mínimo 32 caracteres aleatorios); nunca guardarlo en GitHub ni compartirlo por chat.
- Configurar `SUPABASE_COOKIE_DOMAIN=.tabora.ar` solo en el entorno productivo que comparta sesión entre subdominios; staging debe omitirlo para usar cookie host-only.
- Mantener `SUPABASE_AUTH_ENABLED` apagado hasta que invitaciones y todos los endpoints de negocio estén migrados y probados.
- Integrar OTP y sesión cifrada en staging; no activar el proveedor nuevo mientras endpoints de negocio sigan dependiendo de D1.
- Invitaciones de equipo: vista previa pública, creación/listado/revocación por titulares, solicitud de OTP para cuentas nuevas o existentes y aceptación atómica tras verificar el correo. El desafío en KV vence a los 15 minutos y queda ligado al hash del token y al usuario autenticado.
- Invitaciones fabricante→comercio: creación por fabricante titular, OTP email-first para nuevas cuentas, aceptación directa para titulares existentes y RPC transaccional que vincula/crea el comercio y su primer cartel.
- Probar expiración, reutilización, intentos máximos, refresh/rotación, logout y sesiones múltiples.
- No asociar cuentas por email histórico ni migrar usuarios: cada persona se registra desde cero.

### 3. Adaptador de datos
- Incorporar cliente Supabase server-side en el Worker.
- Usar clave service role solo en secretos del Worker, nunca en frontend.
- Usar contexto JWT del usuario y RLS para operaciones de usuario; para operaciones privilegiadas, validar rol y tenant en servidor antes de usar service role.
- Migrar endpoints por dominio, no reemplazar todo el Worker de una vez.

### 4. Arranque limpio y pruebas
- Confirmar que las 14 tablas de Supabase estén vacías antes del primer registro real.
- Crear una cuenta nueva desde el flujo público de Supabase Auth; no crear usuarios importados ni copiar credenciales.
- Crear desde cero el primer tenant y su membership después de verificar el OTP.
- Probar registro, OTP, login, refresh, logout, recuperación y alta de espacios de trabajo.
- Probar carteles nuevos, generación de códigos nuevos, redirección QR/NFC y cambio de destino.
- Probar invitaciones nuevas, vencimiento, revocación, roles y aislamiento multi-tenant.
- Probar Google OAuth desde cero. No copiar conexiones ni refresh tokens antiguos.
- No mostrar datos demo, registros ficticios ni referencias a carteles antiguos.

### 5. Corte limpio
- Validar staging de punta a punta antes de modificar rutas o dominios productivos.
- Definir una ventana de corte y cambiar el Worker para que use Supabase como única fuente de datos nueva.
- No exportar ni importar delta, usuarios, carteles, códigos, scans, invitaciones ni conexiones desde D1.
- Mantener D1 intacta y fuera del tráfico nuevo durante el período de observación; no borrarla.
- Los códigos QR/NFC antiguos no existirán en la base nueva y no se conservará su redirección. Los carteles nuevos recibirán códigos nuevos.
- Preparar rollback técnico sin reactivar ni mezclar datos antiguos con la base limpia.

## Límites de esta fase

No se importaron usuarios ni datos de producción. No se cambiaron variables del Worker, frontend, DNS, OAuth en producción ni el destino de ningún cartel. No se ejecutó `db push` ni se desplegó el Worker. El proyecto Supabase está preparado como staging de esquema, no como reemplazo productivo todavía.


## Decisión de producto — 2026-12-04: reinicio limpio

El usuario confirmó expresamente que **no quiere migrar datos**. La implementación nueva debe tratar Supabase como una plataforma vacía. Esto reemplaza los apartados anteriores que proponían snapshot, export, checksum, importación, reconciliación de filas o asociación de usuarios históricos.

- No importar ningún registro de D1, ni siquiera los registros que pertenezcan al usuario.
- No crear usuarios Auth a partir de usuarios D1.
- No conservar carteles, short codes, escaneos, invitaciones, membresías, alertas, perfiles, conexiones Google ni sesiones antiguas.
- Los datos de D1 permanecen intactos mientras se desarrolla y valida la versión nueva; no se borran como parte de esta decisión.
- La cuenta inicial se crea con el registro normal de Supabase Auth. Los datos nuevos empiezan desde cero.
- La app no se considera migrada hasta que todos los endpoints de negocio dejen de depender de D1 y las pruebas limpias pasen.
