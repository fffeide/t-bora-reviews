# Tábora Reviews — plan de producto y endurecimiento

Fecha: 10 de noviembre de 2026  
Alcance: exclusivamente Tábora Reviews (`reviews.tabora.ar` y sus servicios asociados).

Este documento no incluye el producto Tábora general: menús, pedidos, delivery, reservas, fidelización, hubs de comercio ni funciones gastronómicas.

## Objetivos

1. Mantener estable el registro, el acceso y la vinculación de carteles que ya fueron probados.
2. Permitir que una identidad tenga más de un espacio autorizado (fabricante y/o comercio) sin duplicar cuentas.
3. Hacer que fabricantes inviten comercios mediante enlaces atribuibles, revocables y de un solo uso al completar el alta.
4. Incorporar invitaciones de equipo con rol definido en servidor, vencimiento y consumo único.
5. Reemplazar enlaces mágicos por códigos de verificación de email de seis dígitos.
6. Convertir el inicio de cada panel en un resumen útil y verificable de carteles, escaneos y reseñas.
7. Simplificar el lenguaje de toda la interfaz a español argentino claro.
8. Retirar cualquier asistente simulado y preparar una futura integración de IA mediante herramientas autorizadas.
9. Diseñar Mercado Tábora como un mercado de fabricantes y soluciones de cartelería vinculadas a Reviews.
10. Preparar una auditoría de seguridad y documentación legal específica de Reviews.

## Hallazgos iniciales del código actual

### Identidad y espacios de trabajo

- El modelo ya contempla varias filas en `memberships` para un mismo `user_id`.
- Las sesiones ya guardan `active_tenant_id`.
- Existen endpoints para listar espacios (`GET /api/auth/tenants`) y cambiar el espacio activo (`POST /api/auth/active-tenant`).
- El registro actual no crea una segunda membresía cuando el email ya existe: vuelve a enviar verificación al usuario existente. Por eso intentar registrarse como fabricante y luego como comercio con el mismo correo no incorpora el segundo espacio.
- Implementado en la rama: `POST /api/auth/create-tenant` permite al titular autenticado crear un segundo espacio de tipo comercio o fabricante. El servidor asigna `business_owner` o `manufacturer_admin`, crea la membresía y cambia el espacio activo. La pantalla Mi Cuenta permite hacerlo sin cerrar sesión. Se agregaron pruebas de creación, persistencia de ambas membresías y rechazo a roles de solo lectura.

### Autenticación por código

- El flujo desplegado usa enlaces mágicos de 15 minutos.
- La petición de acceso está en `POST /api/auth/magic-link`; la verificación se realiza en `POST /api/auth/callback`.
- Implementado en la rama: registro y acceso envían códigos de seis dígitos; se guardan como HMAC-SHA256 ligado al identificador del desafío, con vencimiento de 10 minutos, consumo único, máximo de 5 intentos y rate limit por email. Se usa `AUTH_CODE_PEPPER` si está configurado y, como fallback operativo, el secreto `RESEND_API_KEY` con separación de dominio. El formulario usa `autocomplete="one-time-code"`.
- Los endpoints nuevos son `POST /api/auth/request-code` y `POST /api/auth/verify-code`. La respuesta de solicitud es genérica para no enumerar cuentas.
- El callback de enlaces anteriores se conserva temporalmente para tokens ya emitidos; el frontend nuevo ya no solicita ni presenta enlaces mágicos.
- El frontend debe usar `autocomplete="one-time-code"` y un campo accesible. La sugerencia automática depende del sistema operativo y del cliente de correo; no se puede garantizar en todos los dispositivos.
- Antes de producción, probar entrega real de Resend, código correcto, expiración, reutilización, intentos agotados y registro fallido sin dejar cuentas huérfanas. La columna legacy y los tokens anteriores se retiran después de la transición verificada.

### Dashboard y métricas

- Ya existen paneles separados de negocio y fabricante, además de tipos y métodos para estadísticas.
- El endpoint de resumen del negocio actualmente devuelve escaneos del período, desglose QR/NFC, serie diaria/horaria, carteles destacados, actividad reciente y carteles activos. No devuelve reseñas confirmadas ni visitantes únicos.
- El resumen del fabricante devuelve comercios vinculados, carteles activos, comercios en riesgo y MRR nulo (no hay ledger de suscripciones/cobros).
- El panel de negocio incluye escaneos, carteles y datos de Google Reviews; hay que verificar qué métricas son reales, cuáles son estimaciones y cuáles dependen de una conexión externa.
- Implementado parcialmente en la rama: el dashboard de comercio muestra escaneos de 7/30 días, desglose QR/NFC y cartel más escaneado con datos del endpoint. El dashboard de fabricante ahora muestra escaneos de red de 7/30 días, desglose QR/NFC y cartel más escaneado, excluyendo pruebas. Se quitaron porcentajes sin base de comparación, banners de beta hardcodeados y valores de calificación/reseñas de relleno. La conexión oficial de Google sigue siendo requisito para mostrar métricas de reseñas.
- Nunca presentar escaneos como reseñas confirmadas. No inventar conversiones ni personas únicas si el sistema no las mide.
- Para fabricantes: comercios vinculados, carteles activos, actividad agregada de su cartera, invitaciones pendientes y actividad reciente, respetando el acceso por tenant.

### Invitaciones

- Invitación de fabricante: token aleatorio de alta entropía, hash almacenado, fabricante emisor, alcance, fecha de vencimiento, estado, y aceptación explícita por parte del comercio.
- El fabricante solo ve los datos necesarios para administrar la relación y los carteles. No obtiene acceso general a la cuenta personal ni a otros espacios del comercio.
- Invitación de equipo: implementada en rama para fabricantes. El servidor fija rol y tenant; el invitado no puede cambiarlos. Token de alta entropía, hash en D1, vencimiento, OTP asociado al token y consumo único. El titular puede listar invitaciones pendientes y revocarlas; el rol lector no puede consultar ni revocar invitaciones. Se agregaron smoke tests de permisos y revocación.
- Invitación fabricante → comercio: sigue pendiente el flujo de alta/vinculación atribuible con aceptación explícita. El endpoint actual de alta rápida crea el comercio desde el panel del fabricante; no debe confundirse con una invitación de autoservicio del titular.
- Registrar auditoría de emisión, aceptación, expiración, revocación y cambios de rol.

### Super Admin y seguridad

- El rol `platform_admin` existe en el modelo. La ruta oculta o un nombre difícil de adivinar no constituyen controles de acceso.
- Los endpoints principales de plataforma comprueban `platform_admin` y tenant `platform`; smoke tests ya comprueban denegación a un comercio, acceso de plataforma, suspensión/restauración y registro de auditoría. Sigue pendiente completar la matriz endpoint por endpoint y revisar acciones sensibles adicionales.
- Evaluar Cloudflare Access/MFA para la superficie administrativa y restricciones de red como capa adicional. No usar IP como único factor porque puede cambiar o compartirse.
- Revisar historial Git, frontend compilado, archivos de configuración, reglas, variables públicas, secretos, sesiones, CORS/CSRF, rate limits, dependencias, D1, KV y flujos OAuth.
- Hallazgo de privacidad: el email configurado como autor de commits aparece en los metadatos de los commits consultados por la API de GitHub; no apareció como coincidencia en la búsqueda de código fuente. El repositorio Reviews está configurado como privado. Para próximos commits, configurar el email noreply de GitHub; limpiar metadatos históricos requiere reescritura coordinada del historial y no se hará sin evaluar impactos.
- `firebase-applet-config.json` contiene una Firebase API key y un OAuth Client ID de tipo cliente. Esos identificadores no son equivalentes a una clave privada de servidor; deben tener restricciones de API/origen y las reglas de Firestore deben permanecer denegando acceso directo (la regla actual lo hace).
- En `wrangler.jsonc`, los invocation logs, la persistencia de logs y los traces están desactivados. Revisar observabilidad segura con retención mínima y sin datos personales.
- Si aparece una credencial privada publicada, revocarla y rotarla; quitarla del último commit no elimina copias del historial.
- La presencia de un correo en código público no equivale por sí sola a una filtración de credenciales. Verificar exactamente dónde aparece y qué permisos habilita antes de concluir.
- No imprimir secretos, tokens, correos de usuarios ni datos personales en logs o informes.

### Asistente

- Hallazgo confirmado: el widget flotante actual no era un modelo de IA; respondía con textos prearmados y temporizadores. Se quitó del panel y se eliminó el endpoint local `/api/chat` que devolvía una respuesta genérica cuando no había Gemini configurado.
- La futura integración debe pasar por una API propia, con herramientas permitidas por rol/tenant. El modelo no recibe acceso directo a D1 ni puede ejecutar operaciones fuera de los permisos del usuario.
- Consultas estadísticas pueden ser de solo lectura. Cambios de nombres, descripciones, configuración o permisos requieren validación y confirmación; acciones críticas requieren reautenticación.
- Comparar proveedores por precio real, límites, privacidad, retención, calidad y disponibilidad antes de elegir uno.

### Seguridad del Super Admin

- Los endpoints de plataforma encontrados usan una comprobación server-side que exige `platform_admin` y tenant de tipo `platform`; los endpoints de negocio/fabricante también comprueban rol y tipo de tenant.
- Esto es una buena base, pero falta completar una matriz de permisos por endpoint y probar intentos de acceso cruzado entre tenants, roles y cuentas.
- El panel React tiene una ruta visible `/admin`; ocultarla no agrega seguridad. La protección efectiva debe seguir estando en cada endpoint del Worker.
- La futura integración debe pasar por una API propia, con herramientas permitidas por rol/tenant. El modelo no recibe acceso directo a D1 ni puede ejecutar operaciones fuera de los permisos del usuario.
- Consultas estadísticas pueden ser de solo lectura. Cambios de nombres, descripciones, configuración o permisos requieren validación y confirmación; acciones críticas requieren reautenticación.
- Comparar proveedores por precio real, límites, privacidad, retención, calidad y disponibilidad antes de elegir uno.

### Mercado Tábora y cobros

- Alcance de Mercado Tábora: catálogo y conexión entre fabricantes de cartelería/soluciones físicas y comercios que usan Tábora Reviews. No convertirlo en un marketplace general de todos los rubros.
- Antes de cobrar, validar con Mercado Pago qué producto de marketplace, país, cuentas conectadas, split, comisiones, reembolsos, contracargos, impuestos y liquidaciones aplican.
- La propuesta inicial de ARS 2.999 por comercio (ARS 2.000 al fabricante referente y ARS 999 a Tábora) es una hipótesis comercial, no una liquidación implementada ni un precio final. Definir quién factura, qué servicio presta cada parte, cuándo nace la comisión y cómo se revierte ante cancelaciones.
- No almacenar datos de tarjetas ni credenciales de pago.

### Lenguaje y UX

- Usar español argentino natural: “Ingresá”, “Tu comercio”, “Carteles”, “Escaneos”, “Invitar al equipo”.
- Evitar textos largos, jerga técnica, promesas de “reseñas potenciales” presentadas como hechos y botones que no ejecuten acciones reales.
- Revisar móvil primero, accesibilidad, estados de carga/error/vacío y mensajes accionables.

## Orden de implementación

### Etapa 0 — Base segura (primero)
- Auditoría de código, rutas, secretos, roles, aislamiento multi-tenant y datos.
- Pruebas de regresión de registro, login actual, creación de carteles y vinculación.
- Crear una matriz de permisos y una lista de endpoints.

### Etapa 1 — Identidad y acceso
- OTP por email implementado en rama y pendiente de CI, preview y prueba real de correo; la verificación de invitaciones queda ligada al token de invitación para evitar cruces entre desafíos.
- Alta de espacios múltiples implementada con endpoint autenticado y rol asignado por servidor.
- Probar abuso, expiración, reutilización y aislamiento de espacios en el preview.
- Mantener una migración compatible y una ruta de reversión.

### Etapa 2 — Invitaciones
- Enlace de alta de comercio asociado al fabricante.
- Invitaciones de equipo para fabricantes con rol, vencimiento, uso único, listado de pendientes y revocación.
- Completar enlace de fabricante → alta de comercio atribuible, reutilizable/revocable según el flujo comercial; auditar emisión, aceptación y cambios de relación.

### Etapa 3 — Paneles y UX
- Dashboard de negocio y fabricante con métricas reales.
- Simplificación de textos y navegación.
- Retirar asistente simulado.

### Etapa 4 — Asistente real
- API de proveedor intercambiable, herramientas con permisos y confirmación de cambios.
- Límites de uso y controles de privacidad/costos.

### Etapa 5 — Mercado y monetización
- Catálogo de fabricantes, productos/servicios de cartelería y solicitudes de contacto/cotización.
- Modelo de comisiones y suscripción.
- Integración de marketplace solo después de validar el encuadre técnico, fiscal y contractual.

### Etapa 6 — Revisión profesional
- Auditoría independiente de seguridad/arquitectura y QA.
- Revisión UX/UI.
- Abogado argentino de tecnología y privacidad para términos, privacidad, cookies, EULA/licencia, contratos de fabricantes/comercios y esquema de comisiones.
- Los documentos quedan como borradores hasta su aprobación profesional.

## Criterios para integrar cambios

- Trabajar en ramas y PRs; no editar `main` directamente.
- No desplegar a producción hasta que build, typecheck, smoke tests y controles de seguridad estén aprobados.
- Cada cambio de esquema debe tener migración versionada, compatibilidad y verificación.
- Verificar el deploy automático de Cloudflare después del merge.
- Probar en producción con cuentas de prueba autorizadas, sin exponer datos reales.
- No declarar una función lista hasta verificarla en la aplicación.
