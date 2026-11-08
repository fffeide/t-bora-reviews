# QA checklist — Tábora Reviews

Este checklist es requisito previo al merge y despliegue. No se deben marcar pruebas como aprobadas sin ejecutarlas contra un entorno de staging.

## 1. Registro y acceso

- [ ] Registro válido crea tenant, usuario y membership; no crea sesión antes de verificar el correo.
- [ ] La contraseña se almacena como PBKDF2 con salt individual; nunca en texto plano.
- [ ] El correo sale desde `reviews@tabora.ar`.
- [ ] Token de verificación funciona una sola vez y vence a los 15 minutos.
- [ ] Abrir/previsualizar el enlace sin pulsar «Confirmar correo y entrar» no consume el token; la confirmación se hace mediante POST explícito.
- [ ] Reutilizar token, token vencido o token manipulado devuelve error sin crear sesión.
- [ ] Cuenta suspendida o tenant pausado no puede iniciar sesión.
- [ ] Login por contraseña solo funciona con email verificado.
- [ ] Magic link permite ingresar sin revelar si una cuenta existe.
- [ ] Cookie de sesión incluye HttpOnly, Secure, SameSite=Lax, Path=/ y Domain=.tabora.ar.
- [ ] Al iniciar sesión de nuevo, se revoca la sesión anterior de ese navegador.
- [ ] Logout elimina la sesión en D1 y expira la cookie.
- [ ] Login con contraseña incorrecta y usuario inexistente devuelve el mismo error.

## 2. Seguridad y permisos

- [ ] Escrituras API sin Origin o con Origin distinto del host reciben 403.
- [ ] Un rol distinto de business_owner/business_staff no accede a endpoints de comercios.
- [ ] `business_staff` puede consultar carteles y métricas, pero no crear, editar, retirar, restaurar ni reemplazar carteles.
- [ ] Un comercio A no puede listar, consultar, editar, reemplazar, borrar ni probar carteles de un comercio B.
- [ ] El servidor ignora businessId/tenantId enviados por el cliente y usa la membership autenticada.
- [ ] Los endpoints no implementados devuelven 503; nunca devuelven datos demo.
- [ ] Los contadores de rate limit son atómicos, guardan solo hash de identidad y no guardan email ni IP en claro.
- [ ] Abuso de autenticación, violaciones de rol, escrituras cross-origin, errores internos y fallas D1 generan alerta deduplicada a `acceso@tabora.ar`.
- [ ] Los mensajes de alerta no incluyen contraseñas, tokens, IP ni correo del usuario.
- [ ] Revisar Cloudflare logs/retención de IP de red y documentarlo en privacidad.

## 3. Destinos y redirecciones

- [ ] Aceptar únicamente HTTPS en destinos oficiales de Google Maps/Reviews.
- [ ] Rechazar HTTP, hosts externos, dominios lookalike, credenciales URL y puertos no estándar.
- [ ] `r.tabora.ar/<shortCode>` llega al Worker antes de los assets SPA.
- [ ] La respuesta SPA aplica `Referrer-Policy: no-referrer`; las URLs de verificación con token usan `Cache-Control: no-store`.
- [ ] `reviews.tabora.ar/r/<shortCode>` mantiene compatibilidad con enlaces antiguos.
- [ ] El QR nuevo contiene `?via=qr`; el enlace para programar NFC contiene `?via=nfc`.
- [ ] Cambiar `target_url` no cambia `short_code`.
- [ ] Redirect devuelve 302, Cache-Control no-store y Referrer-Policy no-referrer.
- [ ] Cartel inactivo, en papelera, reemplazado o con canal deshabilitado no redirige.

## 4. Métricas y reemplazos

- [ ] Escaneo real registra solo cartel, canal y fecha; no IP, User-Agent, dispositivo ni ubicación.
- [ ] Prueba manual crea `is_test=1` y no altera métricas reales.
- [ ] Diagnóstico de enlace valida el cartel sin insertar un escaneo.
- [ ] Conteos de cartel y detalle agregan el historial de todo su `lineage_id`.
- [ ] Reemplazo crea un código nuevo, conserva el destino/canales y mantiene historial.
- [ ] El código anterior deja de redirigir.
- [ ] Dos reemplazos concurrentes no pueden crear dos carteles sucesores.
- [ ] El panel muestra visitas reales y no datos estimados como si fueran reales.

## 5. Papelera y retención

- [ ] Enviar a papelera fija `deleted_at`; restaurar vuelve a activo y limpia `deleted_at`.
- [ ] La tarea diaria elimina un linaje solo cuando todas sus eliminaciones cumplen 30 días y no existe reemplazo activo.
- [ ] Una eliminación más reciente reinicia la ventana de retención del linaje.
- [ ] Verificar que el borrado elimina primero scans y luego carteles.

## 6. Infraestructura y despliegue

- [ ] `npm run lint` pasa.
- [ ] `npm run lint:worker` pasa.
- [ ] `npm run build` pasa.
- [ ] `wrangler deploy --dry-run` empaqueta Worker y assets sin publicar.
- [ ] Migraciones D1 aplicadas y registradas en `d1_migrations`.
- [ ] D1 y KV son exclusivos de Reviews; no reutilizar bases de Tábora principal.
- [ ] Configurar `RESEND_API_KEY` como Secret en el Worker; nunca en Git ni frontend.
- [ ] Probar un correo de Reviews y una alerta de seguridad en staging.
- [ ] Probar cron de limpieza en staging con datos sintéticos y confirmar que no borra linajes activos.

## Pendientes conocidos

Google OAuth real, administración, fabricantes, personal, reportes, alertas del panel y operaciones de Mercado Tábora siguen fuera del alcance de esta primera entrega. No habilitarlos hasta que tengan backend y autorización multi-tenant completos.


## CI y análisis estático

- [ ] CodeQL analiza TypeScript y conserva el SARIF como artefacto descargable de Actions.
- [ ] La publicación automática de alertas en la pestaña Security requiere GitHub Code Security habilitado para este repositorio privado; mientras tanto, revisar el artefacto SARIF de cada ejecución.
- [ ] CI usa Node 24.12 o superior, requerido por las versiones actuales de Firebase.

## Integridad de respuestas del frontend

- [ ] Si una operación no está implementada, la API debe conservar el error 503; no convertirlo en una lista vacía.
- [ ] No completar nombres, fechas, tokens de invitación, carteles ni métricas con valores de ejemplo cuando el backend no los devuelve.
- [ ] Un reemplazo solo se considera confirmado si el servidor devuelve el cartel anterior y el nuevo con sus identificadores reales.
- [ ] Las métricas se rechazan si faltan campos obligatorios; un error de respuesta no debe convertirse en cero actividad.
- [ ] La bandeja de facturas, reposiciones y usuarios del fabricante debe distinguir entre «sin registros» y «módulo no disponible».

## Alertas de actividad

- [ ] La primera interacción real de un cartel genera una única alerta informativa.
- [ ] Las pruebas manuales con `is_test=1` no generan alertas de primera interacción.
- [ ] Los reemplazos conservan el linaje: el primer escaneo del cartel nuevo no vuelve a disparar la alerta inicial si el linaje ya tuvo actividad.
- [ ] La tarea diaria genera alertas de inactividad tras 14 días sin escaneos reales y las deduplica por linaje y mes.
- [ ] Cada comercio solo puede listar y marcar como leídas sus propias alertas.
- [ ] Marcar una alerta ajena devuelve 404 sin revelar su existencia.

## Reportes reales y preferencias de entrega

- [ ] El resumen semanal usa exclusivamente escaneos reales de los últimos 7 días y excluye `is_test=1`.
- [ ] La comparación semanal solo calcula variación cuando existe una semana anterior con datos.
- [ ] El resumen no inventa reseñas de Google: indica explícitamente que no existe integración conectada.
- [ ] Los reportes mensuales agregan QR/NFC desde D1 y no fabrican reseñas estimadas.
- [ ] La lista de reportes y el resumen respetan el tenant autenticado.
- [ ] Solo `business_owner` puede guardar preferencias de entrega; el personal recibe 403.
- [ ] Horario, día, email y teléfono se validan; los cambios parciales conservan valores ya guardados.
- [ ] Las preferencias quedan almacenadas, pero el envío automático programado todavía no está habilitado. No comunicar al comercio que ya recibirá emails o WhatsApp.

## Administración de plataforma

- [ ] Solo una sesión con rol `platform_admin` dentro de un tenant `platform` puede listar o cambiar el estado de tenants.
- [ ] Los titulares de comercios y el personal reciben 403 en rutas administrativas.
- [ ] Suspender y restaurar son operaciones auditadas con actor, acción, tenant objetivo y fecha.
- [ ] Un tenant de tipo `platform` nunca puede suspenderse ni restaurarse desde estas rutas.
- [ ] Suspender un tenant impide autenticar sus membresías mientras dure la suspensión; restaurarlo vuelve a habilitarlas.
- [ ] Los cambios de estado no eliminan datos.


## Gestión de personal y atribución de QR

- El titular puede crear, editar y desactivar colaboradores; personal con rol `business_staff` no puede administrar el roster.
- Cada colaborador activo recibe un código QR/enlace corto único, distinto de los códigos de carteles.
- Los escaneos del QR personal se guardan como interacciones reales asociadas al colaborador y al comercio; el destino es el enlace de Google del cartel activo del comercio.
- Los conteos mensuales se calculan desde `scans` reales y excluyen pruebas.
- Desactivar un colaborador conserva el historial de escaneos, pero invalida su enlace. No se eliminan registros históricos.
- Las consultas y escrituras quedan limitadas al tenant autenticado; no se confía en un `businessId` enviado por el cliente.
- La migración `0011_business_staff.sql` agrega el roster y la referencia opcional `scans.staff_id`; no está aplicada a D1 remota.
- La atribución registra que se usó el QR del colaborador, no identifica al cliente ni condiciona su reseña. No se ofrecen premios a clientes por calificaciones.

## Panel de fabricante — primera entrega real

- [ ] La sesión debe pertenecer a un tenant `manufacturer` con rol `manufacturer_admin`.
- [ ] El resumen, los comercios, los carteles y la actividad en riesgo se filtran por el fabricante autenticado; ignorar cualquier `manufacturerId` enviado por el navegador.
- [ ] El alta rápida crea en una única operación D1 el comercio, su titular, la membresía, el cartel inicial y un magic link de 15 minutos.
- [ ] La invitación permite activar el acceso con el token de un solo uso; no debe enviar contraseñas ni reutilizar tokens.
- [ ] Un fabricante no puede consultar ni invitar comercios de otro fabricante.
- [ ] El MRR se muestra como no disponible hasta que exista una fuente real de facturación.
- [ ] Las rutas de marca blanca, importación CSV, plan/facturación, facturas, reposiciones y equipo de fabricante siguen pendientes; no completar la UI con datos ficticios.
- [ ] La migración `0012_manufacturer_business_links.sql` agrega la relación explícita entre tenant fabricante y comercio. No está aplicada a D1 remota.


## Google Business Profile OAuth

- [ ] Sin sesión, endpoints privados devuelven 401.
- [ ] business_staff y tenants no comerciales no pueden conectar ni modificar la ficha.
- [ ] Sin credenciales o clave de cifrado, OAuth responde 503 (fail closed).
- [ ] State se liga a user_id + tenant_id, vence a los 10 minutos y se consume una sola vez.
- [ ] Callback rechaza state vencido, manipulado, reutilizado o de otra sesión.
- [ ] PKCE S256 se valida al intercambiar authorization code.
- [ ] Refresh token y verifier se guardan cifrados y nunca se exponen al navegador ni a logs.
- [ ] Cuentas y ubicaciones se validan con Google en servidor antes de guardarse.
- [ ] Pruebas cross-tenant confirman aislamiento de conexiones.
- [ ] Rating y total son métricas reales; no se simulan reseñas nuevas.
- [ ] No se persiste texto ni nombre de autores de reseñas.
- [ ] Desconexión elimina credenciales y métricas locales aunque falle la revocación remota.
- [ ] Staging prueba OAuth real, selección de ubicación y revocación.
