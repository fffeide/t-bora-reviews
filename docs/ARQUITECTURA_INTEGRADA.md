# Tábora — arquitectura integrada

## Decisión de producto
Tábora Reviews y Mercado Tábora forman una única plataforma: una cuenta, un acceso y una identidad visual. Reviews conserva carteles QR/NFC, comercios, fabricantes, red de fabricantes, estadísticas y reemplazos. Mercado Tábora incorpora catálogo mayorista, distribuidores, vendedores, publicaciones, precios por volumen y pedidos.

Los módulos comparten usuarios y tenants, pero aplican permisos por rol y mantienen límites claros en sus servicios. No son dos productos separados ni se deben crear cuentas duplicadas.

## Infraestructura
- Aplicación: `reviews.tabora.ar`, ya asociada al Worker `taborareviews`; el código nuevo todavía no está desplegado.
- Redirecciones impresas QR/NFC: `r.tabora.ar/:shortCode`; el dominio y el código impreso son permanentes. La URL de destino puede cambiar.
- Worker existente: `taborareviews`.
- D1: `tabora-reviews-db`.
- KV: `tabora-reviews-kv`.
- Resend: usar el dominio remitente ya verificado en la cuenta; configurar la API key como secreto del Worker, nunca en Vite ni en Git.

## Tenancy y roles
Una persona puede tener membresías en más de una organización. Los tipos de organización son platform, manufacturer, distributor, seller y business. Los roles son platform_admin, manufacturer_admin, distributor_admin, seller_admin, business_owner y business_staff.

D1 no implementa Row-Level Security nativa. Cada endpoint deberá autenticar la sesión y filtrar toda lectura/escritura por tenant y permisos en el servidor. Nunca confiar en tenantId/role enviados por el navegador.

## Datos de escaneo
Guardar únicamente cartel, canal (QR/NFC/desconocido) y fecha. No persistir IP, User-Agent completo, huella digital, geolocalización, cookies ni identificadores persistentes. El Worker de redirección responde 302 y registra de forma asíncrona; no renderiza una página intermedia.

## Mercado Tábora
Fabricantes y distribuidores publican productos mayoristas, mínimos, tramos por volumen, stock y plazos. Vendedores y compradores habilitados realizan pedidos. La venta de carteles físicos es independiente de la suscripción de software. No implementar split recurrente ni comisiones de cadena hasta verificar proveedor de pagos y reglas comerciales definitivas.

## Seguridad y despliegue
- No usar Firebase como backend activo; el adaptador HTTP se habilitará solo cuando los endpoints estén implementados y probados.
- No ejecutar migraciones sobre la base del Tábora principal.
- No reutilizar sus Workers, D1 ni KV.
- Los dominios ya están asociados al Worker existente. No desplegar código nuevo ni cambiar DNS hasta validar build, migración, redirect y autenticación.
- Los secretos se cargan en Cloudflare como secrets; nunca se guardan en el repositorio.

## Identidades de correo
- Comunicaciones propias de Tábora Reviews: `Tábora Reviews <reviews@tabora.ar>` (`MAIL_FROM_REVIEWS`).
- Notificaciones y alertas de seguridad: `Tábora Seguridad <acceso@tabora.ar>` (`MAIL_FROM_SECURITY`).
- Ambos remitentes requieren que el dominio `tabora.ar` esté verificado en Resend. La configuración de estos valores no significa que el envío esté activo: el Worker también necesita el secreto `RESEND_API_KEY` y una implementación de envío con validación, límites y registro seguro.
- Nunca incluir tokens, contraseñas, códigos mágicos ni secretos en correos de alerta. En seguridad, enviar un resumen mínimo y un enlace autenticado al incidente cuando exista.


## Prioridad de implementación (noviembre de 2026)

La prioridad operativa actual es Tábora Reviews. Mercado Tábora permanece dentro del mismo ecosistema y comparte identidad/infraestructura, pero sus pantallas y operaciones mayoristas quedan en pausa hasta cerrar Reviews.

### Estado de seguridad y autenticación
- El frontend usa la API HTTP por defecto; el adaptador Firestore no forma parte del bundle activo.
- Las reglas legacy de Firestore deniegan acceso directo desde clientes. No habilitar escrituras directas desde el navegador.
- Registro con contraseña PBKDF2, verificación por enlace de un solo uso (token almacenado como hash y expiración de 15 minutos), sesiones opacas con hash en D1 y cookie HttpOnly/Secure/SameSite=Lax.
- Límite de intentos atómico en D1 mediante hash de identidad y acción; no se almacena IP ni correo en texto claro. KV se usa para deduplicar alertas. Las alertas de abuso se envían al destinatario fijo `acceso@tabora.ar`, sin incluir IP, email ni credenciales.
- Correo transaccional de Reviews usa `reviews@tabora.ar`; alertas de seguridad usan `acceso@tabora.ar`.
- La autorización multi-tenant se realiza en el Worker y filtra carteles por `business_id`; D1 no dispone de RLS nativa.
- Los enlaces permanentes son `https://r.tabora.ar/<shortCode>`. El destino puede actualizarse sin cambiar el código. Los QR se generan con `?via=qr` y los chips NFC se programan con `?via=nfc`.
- Los reemplazos físicos crean un código nuevo y conservan el historial mediante `lineage_id`; el código anterior deja de redirigir. Las pruebas manuales se guardan con `is_test=1` y nunca contaminan las métricas reales. Los carteles enviados a papelera registran `deleted_at`; la tarea diaria elimina el linaje completo solo cuando todos sus carteles llevan al menos 30 días en papelera.
- Los escaneos guardan solo cartel, canal y fecha. No registrar IP, User-Agent, fingerprint ni ubicación. Las pruebas del panel se guardan separadas con `is_test=1` y no cuentan como visitas reales.

### Fabricantes — primera entrega parcial
El Worker ya expone consultas autenticadas para resumen, comercios vinculados, carteles producidos y actividad en riesgo. También permite alta rápida de un comercio con su titular, cartel inicial y magic link de un solo uso, además de regenerar invitaciones dentro de la red del fabricante. El ámbito se deriva siempre de la membership autenticada. El MRR permanece no disponible porque todavía no existe un ledger de facturación.

Siguen pendientes importación CSV, marca blanca persistida, edición de estado de comercios, kit de impresión, equipo de fabricante, plan/facturación, facturas y reposiciones. No sustituir esas operaciones con datos demo ni habilitarlas hasta implementar autorización y pruebas. El acceso demo y el OAuth simulado se retiraron del flujo de producción.

### Condición de despliegue
No desplegar el Worker ni publicar el frontend hasta completar pruebas automatizadas de autenticación, aislamiento entre comercios, CRUD de carteles, QR/NFC, correos y revisión de configuración/secretos. El secreto `RESEND_API_KEY` aún debe configurarse en el Worker antes de habilitar envíos.


## Google Business Profile OAuth

- OAuth 2.0 Authorization Code con PKCE S256 y scope único `https://www.googleapis.com/auth/business.manage`.
- State aleatorio, guardado como hash, ligado a usuario y tenant, de un solo uso y con vencimiento de 10 minutos.
- Code verifier y refresh token cifrados con AES-256-GCM; access tokens efímeros solo en el Worker.
- Los endpoints requieren sesión activa, tenant business activo y rol business_owner. El tenant siempre sale de la sesión autenticada.
- Cuenta y ubicación se validan contra Google antes de asociarlas. Se guarda solo rating promedio y cantidad total, con caché de cinco minutos; no se guardan textos ni autores.
- D1 no tiene RLS nativa: aislamiento aplicado en cada ruta Worker con tenant autenticado, claves foráneas y consultas parametrizadas.
- Desconexión solicita revocación y elimina credenciales y métricas locales.
- Requiere secrets Worker GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_TOKEN_ENCRYPTION_KEY y GOOGLE_REDIRECT_URI.
- El acceso real requiere habilitar las APIs y obtener aprobación de Google Business Profile; no se habilita por crear el OAuth client.
