# Tábora — arquitectura integrada

## Decisión de producto
Tábora Reviews y Mercado Tábora forman una única plataforma: una cuenta, un acceso y una identidad visual. Reviews conserva carteles QR/NFC, comercios, fabricantes, red de fabricantes, estadísticas y reemplazos. Mercado Tábora incorpora catálogo mayorista, distribuidores, vendedores, publicaciones, precios por volumen y pedidos.

Los módulos comparten usuarios y tenants, pero aplican permisos por rol y mantienen límites claros en sus servicios. No son dos productos separados ni se deben crear cuentas duplicadas.

## Infraestructura
- Aplicación: `reviews.tabora.ar` (pendiente de vincular al Worker una vez validado el build).
- Redirecciones impresas QR/NFC: `r.tabora.ar/:shortCode`; el dominio y el código impreso son permanentes. La URL de destino puede cambiar.
- Worker: `tabora-reviews`.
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
- No desplegar producción ni cambiar DNS hasta validar build, migración, redirect y autenticación.
- Los secretos se cargan en Cloudflare como secrets; nunca se guardan en el repositorio.

## Identidades de correo
- Comunicaciones propias de Tábora Reviews: `Tábora Reviews <reviews@tabora.ar>` (`MAIL_FROM_REVIEWS`).
- Notificaciones y alertas de seguridad: `Tábora Seguridad <acceso@tabora.ar>` (`MAIL_FROM_SECURITY`).
- Ambos remitentes requieren que el dominio `tabora.ar` esté verificado en Resend. La configuración de estos valores no significa que el envío esté activo: el Worker también necesita el secreto `RESEND_API_KEY` y una implementación de envío con validación, límites y registro seguro.
- Nunca incluir tokens, contraseñas, códigos mágicos ni secretos en correos de alerta. En seguridad, enviar un resumen mínimo y un enlace autenticado al incidente cuando exista.
