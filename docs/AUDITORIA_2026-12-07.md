# Auditoría integral — Tábora Reviews

**Fecha:** 2026-12-07
**Rama auditada:** `supabase-auth-foundation` @ `2817ba6` (PR fffeide/t-bora-reviews#31, borrador, sin mergear)
**Alcance:** lectura completa de `worker/`, `supabase/migrations/`, `src/api/`, rutas del frontend, `scripts/worker-smoke.mjs`, `wrangler.jsonc`, documentación. No se modificó código.

**Cómo se verificó:** además de leer el código, se aplicaron las 16 migraciones de `supabase/migrations/` sobre un PostgreSQL 16 local (con stubs de `auth.users`, `auth.uid()` y roles `anon`/`authenticated`/`service_role`) y se ejecutaron los flujos como `service_role`, igual que el Worker. Se corrieron typecheck, build y smoke tests.

Leyenda: **Hecho** · **Parcial** · **Pendiente** · **Roto** · **No verificado**

## Seguimiento

**2026-12-11 — P0 SQL resuelto** (rama `claude/trusting-heisenberg-gl9j6s`):
- B1, B2 y B3 corregidos en `supabase/migrations/20261211033707_fix_server_writes_and_invitation_rpcs.sql`.
- Nueva suite de comportamiento `supabase/tests/100_reviews_behaviour.sql` (49 comprobaciones: bootstrap, edición de destino, reemplazo, invitaciones de equipo y de fabricante, escaneos y alertas, aislamiento RLS por rol, RPC bloqueadas para clientes). Se ejecuta con `npm run test:sql` y en CI (`.github/workflows/supabase-sql.yml`, PostgreSQL 17).
- S4 mitigado: los IDs de ruta y de cuerpo se validan antes de armar filtros PostgREST.
- **2026-12-11: migración aplicada en el proyecto Supabase `tabora-reviews`** (estaba pausado; se reactivó). Versión registrada `20261211033707`. Verificado con un test de humo en transacción revertida: edición de destino, reemplazo, invitación de equipo, invitación de fabricante y alerta de primer escaneo OK. Base sigue vacía; Security Advisor sin lints.


**2026-12-11 — Rutas 503 migradas a Supabase** (`worker/supabase-network.ts`, migración `20261211035901_profile_brand_and_manufacturer_network.sql`):
- `PATCH /api/business/profile/:id` (solo titular, solo su comercio; si cambia el destino, los carteles activos se actualizan en la misma transacción con `update_business_profile`).
- `PATCH /api/manufacturer/brand` (solo `manufacturer_admin`).
- `GET /api/manufacturer/businesses`, `GET /api/manufacturer/businesses/:id`, `GET /api/manufacturer/businesses/at-risk` (plan pro) y `POST .../:id/dismiss-risk` (descartes en la tabla `manufacturer_risk_dismissals`, ya no en KV). Todo sale de la RPC `manufacturer_business_overview`, siempre con el fabricante de la sesión.
- `GET /api/manufacturer/users` y `DELETE /api/manufacturer/users/:id` (solo `manufacturer_admin`; no se puede quitar a sí mismo ni a un titular).
- Siguen en 503 (fail-closed) porque la UI no los usa o dependen de decisiones pendientes: `POST /api/manufacturer/businesses` y `/import` (alta con cuenta creada por el fabricante; el flujo vigente es el enlace de invitación), `PATCH /api/manufacturer/businesses/:id` (pausar comercio) y `POST .../:id/invite`.
- **Bug corregido en `worker/supabase.ts`:** con `Prefer: return=minimal` PostgREST responde 201 sin cuerpo y el helper intentaba parsearlo como JSON. Rompía con un 500 (después de guardar) la creación de invitaciones de equipo, los enlaces de alta de comercios y "probar enlace".
- Aplicada en Supabase `tabora-reviews` (versión `20261211035901`); humo en transacción revertida OK (perfil + sincronización de carteles, overview, descarte, sin grants a clientes); base sigue vacía. El Advisor marca solo un INFO esperado: `manufacturer_risk_dismissals` tiene RLS sin políticas porque es exclusiva del servidor.
- Nuevas pruebas: `supabase/tests/110_profile_and_network.sql` (18 comprobaciones SQL) y `scripts/supabase-worker-tests.mjs` (30 pruebas del Worker contra un Supabase simulado: permisos por rol, aislamiento entre tenants, parámetros del cliente ignorados, invitaciones). Corren en CI.


**2026-12-11 — D3: colaboradores como afiliados** (migración `20261211040542_staff_affiliate_scans.sql`, aplicada en `tabora-reviews`):
- Cada colaborador tiene su QR propio; para crearlo alcanza con el nombre (el puesto es opcional y por defecto es "Atención").
- El escaneo de un QR de colaborador se atribuye al colaborador y al comercio, **sin cartel**. Resuelve M5: ya no se acredita al cartel más nuevo.
- Destino: el enlace de Google del comercio (`review_url`) o, si no hay, el del cartel activo más nuevo. Si no hay ninguno, la redirección responde 404 y no registra nada.
- `scans.business_id` es obligatorio y se completa con un trigger que valida que cartel, colaborador y comercio coincidan. La RLS de `scans` ahora filtra por `business_id`.
- Métricas del comercio: el total incluye los escaneos de afiliados (`staffScans` aparte). Las estadísticas por cartel y el panel del fabricante no los cuentan.
- Humo en Supabase con rollback: OK. Pruebas: `supabase/tests/120_staff_affiliates.sql` y 6 pruebas nuevas del Worker (36 en total).

---

## 1. Resumen ejecutivo

1. **Hay tres bugs bloqueantes en el SQL de Supabase**, confirmados en Postgres. Con los flags activos:
   - No se puede **editar el destino de Google** de un cartel ni **reemplazar** un cartel (los bloquea el trigger `private.guard_cartel_update`).
   - **Ninguna invitación se puede aceptar**, ni de equipo ni de fabricante a comercio: las RPC devuelven vacío y el Worker responde 409.
2. **Los "Worker integration smoke tests" no prueban Supabase.** Para Supabase solo comprueban que ciertos textos aparecen en el código (`source.includes(...)`). Todas las pruebas de comportamiento se ejecutan contra D1. Por eso los tres bugs pasan en verde.
3. **Con `SUPABASE_REVIEWS_ENABLED=true`, buena parte del panel devuelve 503**: perfil del comercio, marca del fabricante, comercios del fabricante, Google Business, administración, eliminación de cuenta y creación de espacios. Hoy no se puede activar ni en staging sin perder pantallas.
4. **D1 de producción tiene 3 carteles impresos** (según `docs/MIGRACION_SUPABASE.md`). Como Supabase arranca vacío, al activar el flag esos códigos darían 404 en `r.tabora.ar`. Hay que decidir qué hacer con ellos (ver §10, decisión D1).
5. Typecheck, build, wrangler y CodeQL están en verde. La base de seguridad del Worker es buena (CSRF por Origin, CSP, cookies cifradas, RPC solo para `service_role`, RLS activa en las 14 tablas).

---

## 2. Arquitectura real

```
Navegador (React 19 + Vite SPA)
  └─ src/api/index.ts → httpApi (producción) | mockApi (solo DEV + VITE_API_MODE=mock)
         │  fetch /api/*  (cookie HttpOnly tabora_session)
         ▼
Cloudflare Worker "taborareviews"  (worker/index.ts, Hono)
  orden de middlewares:
   1. headers de seguridad + X-Request-ID
   2. CSRF: Origin exacto en POST/PUT/PATCH/DELETE /api/*
   3. registerSupabaseAuthRoutes   ← activo si SUPABASE_AUTH_ENABLED=true
   4. registerSupabaseReviewsRoutes← activo si SUPABASE_REVIEWS_ENABLED=true (+ fail-closed /api/business*, /api/manufacturer*)
   5. registerAuthRoutes (D1 legado)
   6. registerGoogleBusinessRoutes (D1 legado)
   7. rutas D1 de index.ts (admin, privacidad, fabricante, perfil, etc.)
   8. /r/:shortCode y /:shortCode (solo host r.tabora.ar) → redirect
   9. /api/* → 503 API_NOT_READY ; * → ASSETS (SPA)
  cron diario 04:00 UTC → purgeExpiredTrash (solo D1)
         │                                   │
         ▼                                   ▼
   Supabase (sa-east-1)                  D1 tabora-reviews-db (legado, intacta)
   Auth (OTP) + PostgREST + RPC          KV (rate limit, desafíos, alertas dedupe)
   service_role solo en el Worker
```

Dominios en `wrangler.jsonc`: `reviews.tabora.ar`, `mercado.tabora.ar`, `r.tabora.ar` (custom domains), y previews en `staging-taborareviews.fedeeeloiss.workers.dev` con D1 y KV de preview separados. **No hay variables Supabase propias de preview en `wrangler.jsonc`**; se configuran como secretos/vars en el dashboard (no verificado desde acá).

Código muerto o heredado que sigue en el repo: `src/worker.ts` (entrypoint "Toque" con Gemini), `server.ts`, `src/api/firestoreApi.ts`, `src/lib/firebase.ts`, `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules` y `.aistudio/`. También dependencias sin uso en el Worker: `firebase`, `@google/genai`, `dotenv`.

---

## 3. Mapa de rutas

### 3.1 Frontend (`src/App.tsx`)
Públicas: `/`, `/precios`, `/registro`, `/comenzar`, `/login`, `/ingresar`, `/invitacion/:token`, `/r/:shortCode`, `/status`, `/ui`, legales (`/privacidad`, `/privacy`, `/terminos`, `/terms`, `/cookies`, `/eula`, `/arrepentimiento`).
Comercio: `/dashboard`, `/panel`, `/resumen`, `/carteles`, `/equipo`, `/reportes`, `/resenas`, `/canales`, `/cuenta`.
Fabricante: `/fabricante/*`. Admin: `/admin/*`.

### 3.2 Backend — estado con ambos flags en `true`

| Ruta | Supabase | Nota |
|---|---|---|
| `POST /api/auth/register`, `request-code`, `verify-code`, `logout`; `GET /api/auth/tenants`; `POST /api/auth/active-tenant`; `GET /api/me`; `POST /api/users/:id/onboarded` | Hecho | Sin pruebas de comportamiento |
| `GET /api/auth/invitations/:token` (preview) | Hecho | |
| `POST /api/auth/invitations/:token/accept` | **Roto** | Bug B2 |
| `POST /api/auth/callback`, `create-tenant`, `login-*` | 503 | La UI todavía llama a `/auth/callback` |
| `/api/business/users/invitations` (POST/GET/DELETE) | Hecho | |
| `/api/manufacturer/users/invitations` (POST/GET/DELETE) | Hecho | |
| `POST /api/manufacturer/business-invitations` | Hecho | Permite `manufacturer_staff`; el mensaje dice "solo titular" |
| `POST /api/manufacturer/business-invitations/:token/accept` | **Roto** | Bug B2 + B3 |
| `/api/business/stands` GET/POST, `/:id` GET, `test-scan`, `test-link`, `qr`, `detail` | Hecho | |
| `PATCH /api/business/stands/:id` con `targetUrl` | **Roto** | Bug B1 |
| `POST /api/business/stands/:id/replace` (comercio y fabricante) | **Roto** | Bug B1 |
| `/api/business/staff*` | Hecho | |
| `/api/business/summary`, `/api/manufacturer/summary`, `/api/manufacturer/stands` | Hecho | Horas en UTC (M3) |
| `/api/business/alerts` GET/PATCH | Hecho | |
| `/api/business/reports`, `weekly-preview`, `settings` | Hecho | Sin envío real |
| `/r/:shortCode`, `r.tabora.ar/:shortCode` | Hecho | Códigos de D1 → 404 (decisión D1) |
| `/api/business/google/*`, `/api/oauth/google/callback`, `/api/business/reviews` | **503 / D1** | Bloqueadas por el fail-closed; el callback queda en D1 |
| `/api/business/profile/:id`, `/api/manufacturer/brand`, `/api/manufacturer/businesses` (GET, detalle, at-risk, dismiss-risk), `/api/manufacturer/users` (GET/DELETE) | **Supabase** (2026-12-11) | Ver Seguimiento. Alta directa, import, pausa e invite de comercios siguen en 503 |
| `/api/admin/*` | **D1** | No pasa por el fail-closed; con cookie Supabase responde 401 |
| `/api/privacy/deletion-request` | **D1** | Ídem: con Supabase no se puede borrar la cuenta |
| Llamadas de la UI sin backend (ni en D1): `/auth/magic-link`, `/business/reviews/calibration`, `/manufacturer/billing*`, `/manufacturer/businesses/import`, `/manufacturer/kit/:id`, `/manufacturer/restock-requests` | **Pendiente** | Responden 503: hay botones que no hacen nada |

---

## 4. Inventario de funcionalidades

| Funcionalidad | Estado | Evidencia |
|---|---|---|
| Registro + OTP + bootstrap de tenant | Hecho / No verificado E2E | RPC `bootstrap_initial_tenant` probada OK en Postgres; falta SMTP |
| Sesión cifrada AES-GCM, refresh rotativo | Hecho | `worker/supabase-auth-session.ts` |
| Multi-tenant + cambio de espacio | Hecho | `loadIdentity` valida la membership en cada request |
| Invitaciones de equipo | **Roto** | B2 |
| Invitaciones fabricante → comercio | **Roto** | B2, B3 |
| Crear/listar/ver carteles | Hecho | |
| Editar destino de cartel | **Roto** | B1 |
| Reemplazo de cartel | **Roto** | B1 |
| Papelera / retiro | Parcial | Se marca `trash`, pero no hay purga en Supabase (el cron es solo D1) |
| Redirección QR/NFC + registro de escaneo | Hecho | `record_cartel_scan` probada OK |
| Escaneos de prueba aislados | Hecho | `is_test=true`, todas las métricas filtran `is_test=eq.false` |
| Métricas del comercio | Parcial | Agregación en memoria (hasta 20 000 escaneos por request) y horas en UTC |
| Métricas agregadas del fabricante | Hecho | No expone escaneos por comercio |
| Equipo (colaboradores, códigos, ranking) | Parcial | Funciona, pero el escaneo por código de colaborador se atribuye al cartel activo más nuevo y siempre como `qr` |
| Alerta `first_scan` deduplicada | Hecho | `dedupe_key` único |
| Alerta de inactividad | Pendiente (Supabase) | Solo existe en el cron de D1 |
| Alertas de fabricante | Pendiente | |
| Reportes (histórico, preview, preferencias) | Parcial | No hay envío programado |
| Google Business OAuth | Pendiente (Supabase) | Solo en D1 y bloqueado por el fail-closed |
| Eliminación de cuenta | Pendiente (Supabase) | Solo en D1 |
| Planes / cupos | Parcial | `10/100` carteles por mes, hardcodeado en `supabase-reviews.ts`; sin gating de funciones pagas |
| Cobros | Pendiente | La UI llama a `/manufacturer/billing*`, que no existe |
| Admin de plataforma | Pendiente (Supabase) | Solo en D1 |
| Retención / limpieza (Supabase y KV) | Pendiente | |

---

## 5. Bugs confirmados (bloqueantes)

### B1 — El trigger `guard_cartel_update` bloquea al Worker
`private.guard_cartel_update` (creado en `20261204014828`, redefinido en `20261204015515`) sigue activo después de que las escrituras pasaron a hacerse solo desde el servidor (`20261205000255`). Con `service_role`, `auth.uid()` es NULL, así que:

- `UPDATE cartels SET target_url=…` → `ERROR: Only the business owner can change the Google destination`
- `replace_cartel(...)` → `ERROR: Cartel identity and ownership fields are immutable` (porque cambia `short_code` del cartel viejo)

**Arreglo propuesto:** nueva migración que haga que el trigger omita la verificación cuando `auth.role() = 'service_role'` / `auth.uid() is null`, o que lo elimine, ya que `authenticated` no tiene grants de escritura. Mantener la inmutabilidad de `tenant_id/business_id/manufacturer_id`, salvo para el `short_code` dentro de `replace_cartel`.

### B2 — `select i into invitation` asigna toda la fila al primer campo
En `accept_tenant_invitation` y `accept_manufacturer_business_invitation`, `select i into invitation from public.tenant_invitations i …` mete el registro completo en `invitation.id` y deja `role` y `tenant_id` en NULL. `FOUND` es verdadero y la función termina con `return` vacío sin error. Resultado: **ninguna invitación se acepta nunca**.
Verificado: `found=t id=[(i1,bea10a…,business_staff,…)] role=[<NULL>]`.
**Arreglo:** `select i.* into invitation …`.

### B3 — Referencias ambiguas con parámetros OUT
Una vez corregido B2:
- `accept_tenant_invitation`: `on conflict (user_id, tenant_id)` → `column reference "tenant_id" is ambiguous`, por la columna OUT `tenant_id` de `returns table`.
- `accept_manufacturer_business_invitation`: `where c.business_id = business_id` → `column reference "business_id" is ambiguous`, por la variable local `business_id`.

**Arreglo:** `on conflict on constraint memberships_pkey`, renombrar las variables (`v_business_id`) o usar `#variable_conflict use_column`.

> **Lección:** hace falta una suite SQL real (pgTAP o un script con transacciones revertidas) en CI. Los `includes()` actuales no detectan este tipo de error.

---

## 6. Revisión de seguridad

### Bien resuelto
- Service role solo en el Worker; RPC sensibles con `revoke … from public, anon, authenticated`.
- RLS habilitada en las 14 tablas; escrituras de `cartels`, `business_staff` y `scans` solo desde el servidor; grants por columna.
- Cookie AES-GCM, `HttpOnly`, `Secure`, `SameSite=Lax`, y la identidad se revalida contra `auth/v1/user` en cada request.
- CSRF por `Origin` exacto en todas las escrituras de `/api/*`.
- CSP estricta, HSTS, `nosniff`, `frame-ancestors 'self'`.
- Destinos de redirección limitados a dominios de Google por HTTPS (no hay open redirect).
- Los errores no filtran mensajes ni stack traces; los logs no incluyen PII.
- Fabricante: el resumen es agregado y `/manufacturer/stands` no incluye escaneos.

### Hallazgos

| # | Severidad | Hallazgo | Recomendación |
|---|---|---|---|
| S1 | Media | El rate limit de OTP y registro usa KV (leer, sumar, escribir), que no es atómico y tiene consistencia eventual. Con requests en paralelo se puede superar el límite de 8 verificaciones. | Usar un contador atómico (Durable Object o RPC en Postgres) para `verify-code`, y apoyarse también en el rate limit propio de Supabase Auth. |
| S2 | Media | El rate limit es solo por email, no por IP. Un atacante puede crear muchos usuarios Auth no verificados y mandar OTP a direcciones ajenas (5 cada 15 min por dirección). | Agregar un límite por IP (`CF-Connecting-IP`) y Turnstile en `/register`. |
| S3 | Baja | `register` responde `accountExists: true`, lo que permite enumerar cuentas. | Responder igual en ambos casos. |
| S4 | Baja | `id` y `staffId` de la URL se interpolan dentro de `or=(id.eq.X,short_code.eq.X)` de PostgREST. `encodeURIComponent` no escapa `(` ni `)`, y PostgREST decodifica `%2C`. El filtro externo `business_id` sigue limitando el resultado (no hay cruce entre tenants), pero se pueden manipular condiciones. | Validar los IDs con `^[A-Za-z0-9_-]{1,64}$` antes de construir la query. |
| S5 | Baja | La unicidad del `short_code` entre `cartels` y `business_staff` solo se chequea en la app (hay carrera). Ante una colisión, el colaborador "tapa" al cartel en la redirección. | Tabla `short_codes` única compartida, o un trigger que lo verifique. |
| S6 | Info | `manufacturer_staff` puede crear invitaciones de alta de comercio, pero la policy RLS equivalente y el mensaje de la UI hablan solo de `manufacturer_admin`. | Definir la regla y alinear Worker, RLS y textos. |
| S7 | Info | Cualquiera puede registrarse como **fabricante** sin aprobación y obtener `manufacturer_admin`. | **Aceptado** (D2, 2026-12-11): es el comportamiento buscado. |
| S8 | Info | El fabricante puede cambiar el `target_url` de un cartel de su red al reemplazarlo. | Confirmar que es intencional; si no, conservar el destino del comercio. |
| S9 | Info | `firebase-applet-config.json` incluye una API key de Firebase. Ese tipo de key es pública por diseño, pero el proyecto `rugged-weaver-3pqwl` sigue existiendo. | Borrar el código Firebase y desactivar o borrar ese proyecto si no se usa. |
| S10 | Info | Dos requests en paralelo con el token por vencer refrescan a la vez y la última cookie gana. Supabase tolera la reutilización 10 s, así que en la práctica no se pierde la sesión. | Monitorear; no es urgente. |

---

## 7. Estado de pruebas

| Validación | Resultado hoy |
|---|---|
| `tsc` frontend | OK |
| `tsc` worker | OK |
| `vite build` | OK (aviso de chunk grande) |
| `scripts/worker-smoke.mjs` | OK, pero **solo D1**; para Supabase son aserciones de texto |
| Checks del PR #31 (Workers Builds, CodeQL, build) | OK |
| Migraciones aplicadas a Postgres limpio | OK (16/16) |
| Flujos SQL funcionales | **3 de 7 fallan** (B1 ×2, B2) |
| E2E real con OTP | No realizado (falta SMTP) |

---

## 8. Diferencias entre documentación y código

- El documento maestro y `MIGRACION_SUPABASE.md` dan por implementados el reemplazo, la edición de destino y la aceptación de invitaciones. **Están rotos** (§5).
- "Worker integration smoke tests aprobados" se lee como pruebas de integración de Supabase, pero no lo son.
- El documento maestro dice que el desafío de invitación vence a los 15 minutos. Correcto (`AUTH_CODE_TTL_SECONDS`). El pendiente de registro vive 24 h.
- `README.md`: menciones a Toque, Liquid Glass y magic links. La UI todavía llama a `/api/auth/magic-link`, que no existe. Hay 76 archivos con "Toque" (incluida la interfaz `ToqueApi`).
- Según `MIGRACION_SUPABASE.md`, las migraciones D1 `0021` y `0022` **no estaban aplicadas en producción** el 2026-12-04, pero `main` ya usa `users.has_seen_onboarding` (de `0022`). Si siguen sin aplicarse, `POST /api/users/:id/onboarded` falla hoy en producción. **No verificado.**
- `docs/AUDITORIA_ESTADO_Y_PENDIENTES.md`, `PLAN-REVIEWS-2026-11.md` y `.aistudio/` describen estados anteriores.

---

## 9. Riesgos funcionales y de rendimiento

- **M1.** `record_cartel_scan` hace `count(*)` de todos los escaneos del linaje en cada escaneo, solo para decidir la alerta `first_scan`. Crece de forma lineal en cada redirección. Conviene un `insert … on conflict do nothing` directo.
- **M2.** La redirección hace 2 o 3 viajes secuenciales Cloudflare → São Paulo (staff, cartel, RPC). Se puede resolver con una sola RPC `resolve_short_code`.
- **M3.** Las horas pico, la distribución horaria y los cortes diarios se calculan en UTC. Para Argentina (UTC−3) la hora pico sale corrida 3 h y los escaneos de 21 a 24 h caen en el día siguiente. Usar `America/Argentina/Buenos_Aires` o la zona horaria del tenant.
- **M4.** Resumen y reportes traen hasta 20 000 filas por request y agregan en JS (los reportes miran 730 días). Conviene pasar a RPC de agregación en SQL.
- **M5 — RESUELTO (2026-12-11).** Los escaneos de colaboradores se atribuyen al colaborador y al comercio, sin cartel (D3).
- **M6.** El límite de carteles por plan y el chequeo de cupo no son atómicos (hay carrera) y están hardcodeados.

---

## 10. Decisiones que necesitan al responsable del proyecto

- **D1 — RESUELTA (2026-12-11):** los datos de D1 son todos de prueba; no se preserva ningún código. Contexto original: carteles impresos en D1 (hay 3). Al activar Supabase sus códigos darían 404. Opciones: (a) aceptarlo y reimprimir; (b) un fallback **solo de lectura** en la redirección a D1 cuando el código no exista en Supabase; (c) recrear a mano esos 3 códigos en Supabase. Recomiendo (c): son 3 y no implica migrar datos históricos.
- **D2 — RESUELTA (2026-12-11):** el alta de fabricantes es autoservicio, sin aprobación de Tábora. S7 queda aceptado como comportamiento del producto.
- **D3 — RESUELTA (2026-12-11):** cada colaborador funciona como un afiliado con su propio QR; para crearlo alcanza con el nombre. Los escaneos de su QR se atribuyen al colaborador (y al comercio), no a un cartel.

---

## 11. Backlog priorizado hacia producción

**P0 — Desbloquear lo que ya está "hecho"**
1. Migración que corrige B1, B2 y B3.
2. Suite SQL de comportamiento en CI (Postgres en GitHub Actions con stubs de `auth`), que cubra bootstrap, invitaciones, reemplazo, edición de destino, escaneos, aislamiento RLS por rol y estadísticas.
3. Pruebas de comportamiento del Worker con Supabase (PostgREST mockeado o Supabase local) en lugar de `includes()`.
4. Validar IDs de ruta (S4) y unificar el límite por IP (S1, S2).

**P1 — Completar la migración funcional (sin esto no se puede activar el flag)**
5. Perfil del comercio, marca del fabricante, comercios del fabricante (listar, editar, invitar, at-risk), listado y baja de miembros del fabricante.
6. Google Business OAuth sobre Supabase, registrado antes del fail-closed.
7. Eliminación de cuenta sobre Supabase (Auth admin delete o anonimización, memberships, tokens Google, auditoría).
8. Admin de plataforma sobre Supabase, con rol separado.
9. Cron sobre Supabase: alerta de inactividad, purga de papelera, limpieza de invitaciones vencidas.
10. ~~Resolver la decisión D1~~ (resuelta: datos de prueba, sin acción).

**P2 — Staging**
11. Configurar SMTP de Resend en Supabase y `SUPABASE_SESSION_SECRET` en el Worker de preview.
12. Recorrer los 24 casos E2E del documento maestro con al menos 4 cuentas (owner, staff, admin de fabricante, viewer de fabricante).

**P3 — Producto**
13. Alertas de fabricante, envío programado de reportes, centralizar planes y cupos, cobros (con un modelo de suscripción definido).
14. Rendimiento: M1, M2, M4. Zona horaria: M3.

**P4 — Limpieza y diseño**
15. Eliminar Firebase, `src/worker.ts`, `server.ts`, `.aistudio/` y dependencias sin uso. Renombrar `ToqueApi`. Actualizar el README.
16. Quitar o ocultar los botones que apuntan a endpoints inexistentes, o implementarlos.
17. Revisión visual por pantalla (negro mate + ultramar, Sora / Inter / JetBrains Mono).
