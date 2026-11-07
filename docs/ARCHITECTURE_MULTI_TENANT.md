# Bloque 1 — Arquitectura de identidad y contexto multi-tenant

## Estado
Implementado en la rama `integracion/tabora-ecosistema`; pendiente de ejecución de migraciones y pruebas integrales en un entorno de staging. No aplicar manualmente sobre producción.

## Decisión de arquitectura
- Una identidad de usuario puede pertenecer a varios tenants mediante `memberships`.
- Cada sesión mantiene un `active_tenant_id` explícito.
- La selección activa queda vinculada a la sesión del servidor; no se confía en un tenant enviado como simple filtro por cada endpoint.
- La identidad autenticada se resuelve únicamente cuando existe una membership del usuario para el tenant activo y el tenant está activo.
- El Worker debe derivar el alcance de las consultas desde `authenticateRequest()`; los endpoints no deben aceptar un tenant arbitrario del navegador como autorización.
- D1 no tiene Row-Level Security nativa. La separación se implementa en el backend mediante joins y predicados de membership.

## Cambios
1. Migración `0014_session_active_tenant.sql`: agrega `sessions.active_tenant_id`, preserva sesiones existentes asignando una membership activa determinística e incorpora índices.
2. `authenticateRequest()`: exige que el tenant autenticado coincida con `sessions.active_tenant_id`.
3. Creación de sesión: guarda el tenant inicial derivado de la membership autenticada.
4. `GET /api/auth/tenants`: devuelve únicamente los tenants activos a los que pertenece el usuario y el tenant actualmente seleccionado.
5. `POST /api/auth/active-tenant`: cambia el tenant de la sesión solo si existe una membership activa del mismo usuario.
6. `GET /api/me`: resuelve la identidad exclusivamente dentro del tenant activo de la sesión.
7. `AuthContext` carga las memberships disponibles y actualiza usuario/tenant después de cambiar el contexto.
8. `AppLayout` muestra un selector solo cuando hay más de un tenant y redirige al panel correcto tras el cambio.
9. La conexión de Google Business Profile inicia el flujo OAuth real, en lugar de simular una vinculación con un Place ID fijo.

## Contrato de endpoints
- `GET /api/auth/tenants` — requiere cookie de sesión; devuelve `{ activeTenantId, tenants[] }`.
- `POST /api/auth/active-tenant` — requiere cookie de sesión y JSON `{ tenantId }`; responde con la identidad del tenant seleccionado.
- Errores: `401 UNAUTHENTICATED/SESSION_EXPIRED`, `400 INVALID_TENANT`, `403 TENANT_ACCESS_DENIED`.

## Invariantes de seguridad
- Cambiar `tenantId` en el body no concede acceso: el UPDATE exige una membership del mismo `sessions.user_id`.
- La selección se guarda por sesión; dos sesiones del mismo usuario pueden operar en tenants distintos.
- Un tenant pausado/suspendido no puede seleccionarse.
- Las rutas que usan `authenticateRequest()` reciben un tenant ya verificado.
- No hay RLS nativa en D1; cualquier endpoint que consulte datos multi-tenant sin usar la identidad autenticada sigue siendo un riesgo y debe auditarse en el bloque de APIs.

## Pendientes de validación antes de producción
- Ejecutar migración en staging y comprobar migración desde el esquema 0007 y desde 0013.
- Pruebas de dos tenants: acceso permitido al propio tenant y denegado al ajeno.
- Pruebas de usuario con varias memberships y dos sesiones concurrentes.
- Selector de tenant integrado en la barra superior; solo aparece cuando la cuenta tiene más de una membership y el cambio se confirma contra el backend.
- Auditar cada handler de `worker/index.ts` para garantizar que filtra por el tenant autenticado o por una relación explícita autorizada.
- Verificar compatibilidad con los clientes web que consumen `/api/me`.

## Seguridad operativa
Esta rama no implica despliegue. No se ejecutaron migraciones remotas, no se modificaron bindings ni secretos de Cloudflare y no se hizo merge a `main`.
