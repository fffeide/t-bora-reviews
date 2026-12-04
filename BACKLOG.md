# Backlog — Tábora Reviews

**Estado:** aprobado  
**Fuente de producto:** `PRD.md` aprobado  
**Regla:** este backlog ordena el MVP. Que una función exista parcialmente en el código no significa que esté terminada: debe superar sus pruebas en staging.

## Por hacer

## Migración a Supabase (staging)

- [x] **S0.1 — Crear proyecto regional.** Proyecto `tabora-reviews` en São Paulo (`sa-east-1`); el proyecto Virginia quedó pausado y Proyecto Bondi no se modificó.
- [x] **S0.2 — Crear esquema inicial Reviews.** 14 tablas PostgreSQL con IDs históricos de negocio en texto, perfiles vinculados a Supabase Auth y tablas del marketplace excluidas.
- [x] **S0.3 — Aplicar RLS y permisos mínimos.** RLS habilitado en todas las tablas; credenciales Google y escrituras administrativas reservadas al servidor; permisos sensibles restringidos por columna.
- [x] **S0.4 — Documentar arquitectura y etapas.** Ver `docs/MIGRACION_SUPABASE.md`.
- [x] **S0.5 — Decidir el tratamiento de D1.** El usuario confirmó el 2026-12-04 que no quiere migrar datos. No habrá export, checksum, import ni asociación de identidades históricas.
- [x] **S0.10 — Cerrar permisos de escritura server-only.** Revocados grants directos de `anon`/`authenticated` sobre membresías, OAuth state, auditorías, métricas y escrituras de escaneos; verificación posterior sin hallazgos de seguridad.
- [ ] **S0.6 — Preparar Auth de staging.** La configuración exacta de SMTP Resend, OTP de 6 dígitos/10 minutos y URLs quedó documentada en `docs/CONFIGURACION_AUTH_SUPABASE.md`; falta cargar SMTP y ajustar Auth en el Dashboard.
- [x] **S0.7a — Crear la base del adaptador Worker.** OTP, verify, refresh, get-user y REST con token de usuario o service role; bindings opcionales y smoke checks. Aún no se usa en rutas.
- [ ] **S0.7b — Integrar autenticación y endpoints.** Cookies seguras, rotación de refresh, registro/login/invitaciones y migración por dominio; mantener D1 como fuente productiva hasta validar.
- [ ] **S0.8 — Arranque limpio y QA.** Confirmar base vacía, crear cuenta nueva, tenant y carteles desde cero; validar flujos y aislamiento sin importar registros de D1.
- [ ] **S0.9 — Preparar corte y rollback.** Sin cambio productivo hasta que todas las pruebas y reconciliaciones pasen.


### 0. Preparación y decisiones que bloquean el MVP

- [x] **B0.1 — Confirmar el entorno de trabajo.** Identificar rama, commit, estado del PR y diferencias entre producción y preview. No desplegar ni tocar recursos de producción durante QA.
- [ ] **B0.2 — Cerrar el alcance comercial mínimo.** Definir límites por cantidad de clientes para los planes de fabricantes y funciones incluidas en cada uno.
- [ ] **B0.3 — Cerrar el plan gratuito y Premium de comercios.** Definir qué funciones son gratuitas y cuáles requieren Premium; no activar cobros hasta tenerlo definido.
- [ ] **B0.4 — Definir reglas de carteles y retención.** Resolver duración de recuperación, papelera, reemplazos y qué ve el cliente cuando el cartel está sin reclamar, retirado o recuperado.
- [ ] **B0.5 — Definir alcance de canales.** Confirmar QR, NFC o ambos y si existe alguna restricción por plan.
- [ ] **B0.6 — Definir el alcance de una cuenta Google.** Confirmar si el MVP admite una sola ubicación de Google Business Profile por comercio.
- [ ] **B0.7 — Recortar funciones secundarias del MVP.** Decidir si canales adicionales, QR individual de personal y reportes programados quedan fuera de la primera entrega.
- [x] **B0.8 — Definir la clasificación interna y sus recorridos.** Administración Tábora (solo asignación interna), fabricante, comercio con fabricante asociado por invitación y comercio sin fabricante por registro directo. La clasificación se usa para permisos y lógica; no se muestra como etiqueta al usuario.
- [ ] **B0.9 — Validar distribución mediante MercadoLibre.** Confirmar qué enlaces, mensajes y materiales físicos admite la plataforma; definir un flujo de entrega del cartel que no dependa de enviar URLs acortadas por mensajería posventa.

### 1. Base, autenticación y acceso


- [x] **B1.1 — Verificar registro y verificación de correo.** La entrega real del código, registro, verificación principal e inicio de sesión fueron probados por el usuario y funcionaron. Se verificaron automáticamente vencimiento, reutilización, bloqueo al quinto intento y ausencia de autenticación con fixtures incompletos; el flujo real de correo sigue validado por la prueba del usuario.
- [ ] **B1.2 — Verificar inicio y cierre de sesión.** En curso: agregar pruebas automáticas de expiración y cierre/revocación de la sesión actual. Pendiente: revocación de todas las sesiones, recuperación de acceso y validación E2E en staging.


- [ ] **B1.4 — Completar la matriz de permisos.** Probar endpoints de comercio, fabricante y administración, incluyendo intentos de acceso cruzado entre organizaciones.
- [ ] **B1.5 — Corregir mensajes y estados de error.** Distinguir claramente entre falta de datos, módulo no disponible, error de conexión y falta de permisos.

### 2. Carteles, QR/NFC y redirección



- [ ] **B2.2 — Validar entrega y reclamo de carteles.** Probar el recorrido fabricante → comercio, incluyendo un cartel escaneado antes de ser reclamado.
- [ ] **B2.3 — Unificar los estados del cartel.** Hacer coincidir interfaz, API y redirección para sin reclamar, activo, retirado, recuperado e inválido.
- [ ] **B2.4 — Validar redirección QR.** Confirmar que el QR llega directamente a Google, registra el canal correcto y no muestra una pantalla intermedia.
- [ ] **B2.5 — Validar redirección NFC.** Confirmar que el NFC llega directamente a Google, registra el canal correcto y respeta si el canal está habilitado.
- [ ] **B2.6 — Validar cambio de destino.** Confirmar que el comercio puede cambiar el enlace Google sin cambiar la URL corta ni tener que reimprimir.
- [ ] **B2.7 — Validar retirada, recuperación y reemplazo.** Comprobar permisos, conservación de historial, identidad/linaje y comportamiento de los enlaces anteriores.
- [ ] **B2.8 — Validar privacidad del escaneo.** Confirmar que se guardan solo los datos aprobados y que pruebas/manuales no contaminan las métricas reales.

### 3. Paneles y operaciones

- [ ] **B3.1 — Validar panel del comercio.** Revisar carteles, destino Google, escaneos reales, desglose QR/NFC e historial, diferenciando correctamente comercio independiente y comercio vinculado.
- [ ] **B3.2 — Validar panel del fabricante.** Revisar clientes y carteles asignados, estados y enlaces; asegurar que no pueda ver métricas privadas ni reseñas del comercio y que no se apropie de comercios independientes.
- [ ] **B3.3 — Validar invitaciones y equipo.** Probar invitaciones, vencimiento, revocación, roles y transferencia de propiedad donde esté implementada.
- [ ] **B3.4 — Validar administración de plataforma.** Probar consulta, suspensión, restauración, apelación y registro de auditoría, sin impersonar usuarios.
- [ ] **B3.5 — Eliminar o desactivar datos de demostración.** Asegurar que ningún panel muestre clientes, reseñas, cobros, actividad o métricas inventadas.

### 4. Google Business Profile

- [ ] **B4.1 — Preparar credenciales y configuración de Google.** Configurar OAuth, APIs, callback y secretos únicamente en staging.
- [ ] **B4.2 — Probar conexión y selección de ubicación.** Validar autorización real, selección de cuenta/ubicación y permisos del titular.
- [ ] **B4.3 — Probar métricas y desconexión.** Verificar calificación y cantidad de reseñas disponibles, actualización, expiración/revocación y eliminación de datos locales al desconectar.
- [ ] **B4.4 — Manejar fallas de Google.** Mostrar estados claros cuando falten permisos, venza la conexión o Google no responda, sin inventar métricas.

### 5. Seguridad, calidad y preparación de producción

- [ ] **B5.1 — Completar pruebas de aislamiento multi-tenant.** Cubrir carteles, fabricantes, personal, reportes, alertas, integraciones y administración.
- [ ] **B5.2 — Endurecer accesos sensibles.** Resolver MFA para administración, rate limiting de borde/anti-bot y política CSP compatible con los recursos reales.
- [ ] **B5.3 — Completar auditoría y privacidad.** Registrar acciones sensibles y verificar exportación/eliminación, retención y minimización de datos.
- [x] **B5.4 — Ejecutar controles automáticos.** Pasar lint, typecheck, build, CodeQL y pruebas disponibles; corregir todos los bloqueantes.
- [ ] **B5.5 — Ejecutar QA E2E en staging.** Completar los recorridos del PRD con cuentas y datos de prueba reales, sin marcar como aprobada una prueba no ejecutada.
- [ ] **B5.6 — Preparar producción con rollback.** Configurar D1, KV, Assets, secretos, correo y migraciones; hacer backup y plan de reversión antes de cualquier despliegue.
- [ ] **B5.7 — Revisar documentación legal y textos comerciales.** Corregir promesas de precios, cobros, SLA y funciones que todavía no estén operativas.

### 6. Funciones posteriores al MVP

- [ ] **F6.1 — Implementar reportes programados** solo después de definir alcance, zona horaria, canal, reintentos y estado de entrega.
- [ ] **F6.2 — Ampliar alertas de reputación** cuando se definan criterios y umbrales para reseñas negativas o caída de calificación.
- [ ] **F6.3 — Incorporar múltiples ubicaciones Google** si se aprueba para una etapa posterior.
- [ ] **F6.4 — Evaluar QR individual para personal y canales adicionales** si se confirma su prioridad.
- [ ] **F6.5 — Evaluar automatizaciones y funciones avanzadas** sin incorporar review gating ni funciones excluidas por el PRD.

## Reinicio limpio sobre Supabase — avance de staging

- [x] **S0.11 — Probar aislamiento RLS básico.** Pruebas transaccionales sintéticas: comercio A/B solo ve sus propios carteles y escaneos; fabricante ve carteles del comercio vinculado, pero no sus escaneos privados. Se verificó además que el cliente no puede elevar roles ni insertar escaneos, mientras que el titular sí puede editar el destino de su cartel. Todos los fixtures se revirtieron con `ROLLBACK` y se verificó que no quedaron filas.
- [ ] **S0.12 — Configurar SMTP de Resend en Supabase Auth.** Requiere cargar la credencial SMTP como secreto directamente en el Dashboard y configurar OTP de seis dígitos; no compartir la clave en chat ni versionarla.
- [ ] **S0.13 — Integrar OTP y sesiones Supabase en Worker.** Implementar Auth y sesiones nuevas; D1 no será fuente de datos de la aplicación nueva.

## En curso

**Sprint 2 — Alta independiente y creación de carteles**
- [ ] **B1.3 — Verificar espacios de trabajo, tipos de cuenta y roles.** Confirmar el origen de la cuenta y la relación con fabricante desde datos confiables del backend.
- [ ] **B1.6 — Corregir la experiencia inicial según modalidad.** El panel debe mostrar acciones útiles según exista o no fabricante asociado, sin exponer etiquetas internas ni asumir que todos los comercios esperan una invitación.
- [ ] **B2.1 — Validar creación de carteles propios.** Habilitar y validar la creación desde el panel real para comercios sin fabricante asociado.
- [ ] **B2.9 — Generar recurso imprimible del cartel propio.** Previsualizar y descargar el QR del cartel propio en formato apto para impresión.

## Terminado

- [x] **D0 — PRD aprobado.** Alcance, usuarios, reglas principales, exclusiones y criterios de aceptación documentados en `PRD.md`.
- [x] **D1 — Revisión inicial del repositorio.** Identificada la arquitectura React/Vite + Cloudflare Worker + D1/KV, las migraciones y las áreas principales de producto.
- [x] **D2 — Inventario inicial de implementación y riesgos.** Revisados el documento de auditoría, el checklist QA, el plan de Reviews, tipos de frontend y rutas principales del Worker. Este inventario no equivale a QA aprobado.
- [x] **D3 — Actualización de alcance aprobada.** Documentados los cuatro tipos internos de cuenta, los recorridos de invitación y alta directa, y la creación de carteles propios imprimibles.

---

### Sprint 1 — Cierre
- [x] **B0.1 — Entorno de trabajo diagnosticado.** Rama, commit, PR abierto y automatización de despliegue identificados; no se confirmó un staging aislado.
- [x] **B5.4 — Controles automáticos disponibles.** Build/typecheck/smoke tests y CodeQL finalizaron correctamente en el último commit verificado. El script `lint` del proyecto ejecuta TypeScript; no hay un ESLint separado.
- [ ] **B1.1 — Casos límite de OTP.** El recorrido principal fue probado por el usuario; los casos de vencimiento, reutilización y agotamiento de intentos siguen pendientes.

## Límite del MVP

El MVP termina al completar **B0 a B5** y superar todos los recorridos E2E del PRD en staging. Las tareas **F6** quedan fuera de la primera entrega, salvo que se cambie expresamente el PRD y se vuelva a aprobar el alcance.

**Importante:** este backlog no autoriza merges, cambios de código, migraciones ni despliegues. Cada sprint se propone y aprueba por separado. Las tareas se toman de a una o en grupos pequeños, y no se avanza al sprint siguiente hasta que el usuario pruebe el resultado.


## Decisión aprobada — 2026-12-04: sin migración de datos

- [x] No importar usuarios, tenants, memberships, carteles, scans, invitaciones, alertas, métricas, sesiones ni conexiones OAuth desde D1.
- [x] Mantener D1 intacta durante desarrollo y QA; no borrar ni modificar producción.
- [ ] Reescribir los endpoints de negocio para Supabase; el Worker todavía contiene dependencias D1 y no puede cambiarse el proveedor de Auth de forma aislada.
- [ ] Dar de alta la primera cuenta desde Supabase Auth y crear un tenant nuevo al verificar el correo.
- [ ] Completar QA E2E sobre base vacía antes del corte de tráfico.
