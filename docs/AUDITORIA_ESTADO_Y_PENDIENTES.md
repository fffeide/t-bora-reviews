# Auditoría técnica y estado real — Tábora Reviews

Última revisión: 7 de noviembre de 2026  
Rama de trabajo: integracion/tabora-ecosistema  
Pull request: #1 — se mantiene en draft  
Alcance: Reviews. Mercado Tábora permanece en pausa.

## 1. Estado ejecutivo

La rama integra una base de aplicación multi-tenant, autenticación, gestión de carteles QR/NFC, analítica, alertas, reportes, gestión de fabricantes y conexión OAuth de Google Business Profile. Se añadieron controles de seguridad, pruebas de aislamiento y una base D1 de preview aislada.

**No está lista para producción.** La infraestructura actualmente vinculada a los dominios de producción no coincide con la configuración que necesita esta aplicación:

- Los dominios reviews.tabora.ar, mercado.tabora.ar y r.tabora.ar apuntan al Worker taborareviews.
- La configuración actual de ese Worker solo muestra el secreto RESEND_API_KEY; no aparecen los bindings D1, KV ni Assets.
- La D1 de producción registra únicamente las migraciones 0001 a 0007.
- El código de esta rama necesita también las migraciones 0008 a 0013.
- No se desplegó esta rama a producción ni se aplicaron migraciones sobre la D1 de producción.

No conectar el código actual a la D1 de producción ni desplegarlo hasta completar la configuración de recursos, aplicar migraciones con un plan de rollback y terminar QA.

## 2. Arquitectura

- Frontend: React, TypeScript, Vite y React Router.
- Backend: Cloudflare Worker con Hono.
- Persistencia: Cloudflare D1.
- Estado efímero / rate-limit y deduplicación de alertas: Cloudflare KV.
- Archivos estáticos: binding ASSETS.
- Correo transaccional: Resend.
- Google Business Profile: OAuth 2.0 Authorization Code + PKCE.
- Dominios previstos: reviews.tabora.ar, mercado.tabora.ar y r.tabora.ar.

### Separación de entornos

| Recurso | Producción | Preview aislado |
|---|---|---|
| D1 | tabora-reviews-db | tabora-reviews-preview-db |
| D1 ID | ad08a040-8417-46e3-96ed-159dd3f986f9 | f9bf2221-7e2f-4756-a7dc-040d68ee0568 |
| KV | tabora-reviews-kv | tabora-reviews-preview-kv |
| KV ID | d40f3ec828634238ac84da5c9991e579 | 79104d1a13c74d599e594a944ac463df |

La D1 de preview tiene las 13 migraciones aplicadas. PRAGMA foreign_key_check no devolvió infracciones. La base de preview está vacía de datos de clientes; contiene el esquema y la tabla de control de migraciones.

El comando de Cloudflare Workers Builds ejecutó bun install, bun run build y wrangler preview correctamente. El preview no tiene URL activa porque no se habilitaron preview_urls; no se abrió una URL pública de prueba.

## 3. Modelo de datos y aislamiento

Entidades principales:

- users, memberships, tenants y sessions.
- magic_link_tokens y auth_rate_limits.
- cartels y scans.
- business_staff.
- business_alerts y business_report_settings.
- platform_audit_logs.
- marketplace_listings, marketplace_price_tiers y wholesale_orders.
- google_oauth_states, google_business_connections y google_review_metrics.

D1 no implementa Row-Level Security nativa. El aislamiento se aplica en el Worker: identidad y tenant derivados de la sesión, roles explícitos, SQL parametrizado y filtros tenant-scoped. Se añadieron pruebas para impedir que un comercio lea o elimine la conexión Google de otro tenant.

Pendiente: ampliar las pruebas cross-tenant a cada endpoint, especialmente fabricante, personal, reportes, alertas, carteles y cualquier operación futura de Mercado.

## 4. Autenticación y seguridad implementadas

- Contraseñas nuevas: mínimo 15 caracteres, PBKDF2-HMAC-SHA256, salt aleatorio y 600.000 iteraciones.
- Hashes anteriores siguen siendo válidos y se actualizan al iniciar sesión correctamente.
- Verificación de hashes antiguos realiza trabajo adicional para mantener un coste mínimo comparable y reducir diferencias de tiempo.
- Magic links aleatorios, de un solo uso y con expiración.
- Sesiones opacas: el token no se guarda en claro en D1.
- Cookies HttpOnly, Secure, SameSite=Lax en producción.
- Protección CSRF: las escrituras API requieren Origin idéntico al origen de la solicitud.
- Rate limit por identidad/correo mediante contadores atómicos en D1.
- Login directo de demostración deshabilitado.
- Cabeceras X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Cross-Origin-Opener-Policy y HSTS.
- Respuestas API con Cache-Control: no-store.
- Se eliminó el envío de contraseñas en query strings de navegación; las URLs antiguas con esos parámetros se limpian.
- Alertas de seguridad para ciertos errores, bloqueos de rol y fallas de tareas.

### Ciclo de vida de sesiones — revisión 23/11/2026

- Las sesiones estándar se emiten con vencimiento de 14 días; las de platform_admin, 4 horas.
- El Worker comprueba `sessions.expires_at` en la autenticación y en `/api/me`; una sesión vencida no debe autenticar.
- El cierre de sesión elimina de D1 el hash de la sesión actual y envía una cookie con `Max-Age=0`.
- Al iniciar sesión en un navegador que ya presenta una cookie Tábora, `issueSession` elimina esa sesión anterior antes de emitir la nueva.
- Pendiente: cierre/revocación de todas las sesiones de una cuenta, recuperación de acceso y pruebas E2E en staging. La prueba automatizada de expiración y logout se incorporó al smoke test y debe pasar CI antes de considerarse validada.

### Seguridad pendiente

- MFA obligatorio para platform_admin y recomendable para manufacturer_admin.
- Rate limiting de borde/IP y protección anti-bot para login, registro y endpoints públicos de escaneo.
- Política CSP definida tras inventariar todos los orígenes externos y recursos del frontend.
- Auditoría persistente para cambios de carteles, personal, configuración, integraciones y acciones de titular.
- Política de rotación de GOOGLE_TOKEN_ENCRYPTION_KEY y procedimiento de re-cifrado.
- Recuperación/cambio de contraseña, cierre de todas las sesiones y gestión de dispositivos.
- Exportación y eliminación de cuenta con reglas de retención.
- Facturación, suscripciones y cobros todavía no están implementados; no activar textos de precios, períodos de gracia o SLA como compromisos operativos hasta construirlos y validarlos.
- Revisar logs/alertas y definir retención sin guardar datos personales innecesarios.

## 5. Google Business Profile OAuth

Implementado en la rama:

- Authorization Code con PKCE S256.
- State aleatorio almacenado como hash, ligado a usuario y tenant, un solo uso y TTL de 10 minutos.
- Refresh token y PKCE verifier cifrados con AES-256-GCM.
- Access token solo en memoria del Worker.
- Solo business_owner de un tenant business activo puede conectar o administrar la ficha.
- Cuenta y ubicación se validan contra Google antes de guardarse.
- Se guardan solo promedio y total de reseñas con caché de cinco minutos; no se almacenan textos ni autores.
- Desconexión solicita revocación y elimina datos locales.
- La integración falla cerrada con 503 si faltan credenciales.

Pendiente externo antes de habilitarla:

- Crear/configurar el OAuth Client en Google Cloud.
- Registrar exactamente https://reviews.tabora.ar/api/oauth/google/callback.
- Habilitar Business Profile Account Management API, Business Information API y Google Business Profile API.
- Obtener el acceso/aprobación de Google que corresponda al proyecto y scope business.manage.
- Configurar GOOGLE_CLIENT_ID como variable y GOOGLE_CLIENT_SECRET + GOOGLE_TOKEN_ENCRYPTION_KEY como secrets del Worker.
- Probar autorización real, cuentas, ubicaciones, métricas, expiración, revocación y permisos en staging.

La implementación actual entrega métricas agregadas; no administra respuestas ni publica respuestas a reseñas.

## 6. Reportes y notificaciones

La API permite guardar preferencias de día, hora, canal, email y teléfono. Sin embargo, la tarea scheduled actual solo limpia papelera, sesiones, magic links, rate limits y genera alertas de inactividad. No envía reportes semanales.

- Envío semanal por email: pendiente.
- WhatsApp: pendiente; no hay proveedor/API configurado.
- Zona horaria por comercio: pendiente.
- Ledger de entregas, idempotencia, reintentos y estado de entrega: pendiente.

No mostrar ni prometer reportes programados como funcionalidad activa hasta implementar y probar el scheduler.

## 7. Rendimiento y observabilidad

- Se aplicó lazy loading a las rutas: el entry JS bajó de aproximadamente 922,5 kB a 350,7 kB minificados (108,3 kB gzip); el chunk React queda en 120,9 kB.
- El build ya no emite advertencia de chunks superiores a 500 kB. Conviene seguir midiendo LCP/INP en móviles reales.
- Wrangler tiene observability habilitada, pero invocation_logs y persist están desactivados; no hay historial persistente de logs de invocación.
- Logpush está desactivado en el Worker de producción actual.
- Definir métricas, alertas, retención y procedimiento de respuesta antes de producción.

## 8. Estado de QA

- Build frontend: exitoso en Cloudflare Workers Builds.
- Wrangler preview: exitoso, sin URL activa.
- D1 preview: 13/13 migraciones aplicadas.
- Foreign key check en preview: sin infracciones.
- Smoke tests añadidos: autenticación, CSRF, permisos de roles, tenant isolation Google, OAuth fail-closed, protección contra password en URL y upgrade de hashes PBKDF2.
- GitHub Build and typecheck y CodeQL: revisar sus resultados del último commit antes de marcar el PR como listo.
- OAuth real: no probado; depende de credenciales y aprobación de Google.
- Producción: no desplegada desde esta rama.

## 9. Bloqueantes para producción

1. Configurar los bindings D1, KV y Assets del Worker de producción, además de las variables y secrets necesarios.
2. Aplicar las migraciones 0008 a 0013 a la D1 de producción en una ventana controlada, con backup/verificación y rollback.
3. Configurar Resend y probar entrega de email, dominios y SPF/DKIM/DMARC.
4. Configurar Google Cloud OAuth y validar acceso real en staging.
5. Implementar el scheduler de reportes o retirar temporalmente las opciones que todavía no entregan.
6. Completar MFA, rate limiting de borde, CSP, auditoría y política de retención.
7. Resolver el bundle grande y revisar rendimiento en móvil.
8. Ejecutar pruebas E2E y regresión de los flujos de registro, login, carteles, QR/NFC, fabricantes, personal, reportes y OAuth.
9. Revisar CI, CodeQL, preview y rollback; recién entonces evaluar merge y despliegue por separado.
10. Revisión legal profesional: validar titular, CUIT, domicilio y emails legales; los términos mencionan beta, precios, período de gracia y SLA que todavía no tienen facturación/medición operativa implementada. Todos los documentos legales siguen marcados como borrador.

## 10. Límite operativo

Esta rama no se mergeó. No se desplegó a producción. No se modificó la D1 ni el Worker de producción. Los únicos recursos nuevos son la D1 y KV de preview aislados, y las 13 migraciones se aplicaron exclusivamente a esa D1 de preview.
