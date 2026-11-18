# PRD — Tábora Reviews
**Estado:** borrador para aprobación  
**Repositorio:** `fffeide/t-bora-reviews`

## 1. Producto y objetivo

Tábora Reviews es una plataforma SaaS para fabricantes de carteles y comercios que quieren facilitar la captación de reseñas en Google y medir el uso de sus carteles físicos mediante QR y/o NFC.

El cliente final escanea o acerca el teléfono al cartel y llega **directamente a Google**, sin una pantalla intermedia de Tábora. Tábora conserva una URL corta y permanente por cartel, registra la interacción y redirige al destino de Google configurado por el comercio. El comercio puede cambiar ese destino sin reimprimir el cartel.

Tábora Reviews se limita a reputación y captación de reseñas. No incluye el hub general de comercios, menús, pedidos, delivery, reservas, catálogo gastronómico, wallet, puntos ni fidelización.

## 2. Usuarios y capacidades

### Cliente final
- Escanea QR o acerca el teléfono al NFC.
- Es redirigido directamente al enlace de reseñas de Google del comercio.
- No necesita crear una cuenta en Tábora ni entregar datos personales.

### Fabricante
- Se registra libremente y administra su organización.
- Organiza la información por **Clientes → carteles**.
- Consulta datos operativos de sus comercios asignados, carteles, estados, fechas y enlaces; no ve reseñas, métricas privadas ni actividad analítica del comercio.
- Crea y administra carteles, prepara archivos/recursos para impresión y entrega, y gestiona su equipo con roles predefinidos.
- Puede editar o retirar carteles durante las primeras 24 horas de su creación; después esas acciones quedan bajo control del comercio, según las reglas ya acordadas.
- Puede recuperar carteles retirados. La recuperación conserva el identificador y la URL originales.

### Comercio
- Puede reclamar un cartel recibido de un fabricante o crear sus propios carteles si es independiente.
- Administra el destino de Google, carteles, estadísticas de escaneos, reportes, alertas y equipo.
- Puede conectar Google Business Profile para consultar datos disponibles de la ficha y sus reseñas.
- Puede pausar, retirar, recuperar o reemplazar carteles conforme a las reglas del producto.
- Tiene propietario principal y equipo con roles predefinidos; el propietario puede invitar, quitar integrantes y transferir la propiedad.
- El fabricante no accede al panel ni a los datos privados del comercio.

### Administración de Tábora
- Consulta fabricantes, comercios, usuarios, carteles, incidencias y configuración de plataforma.
- No puede ingresar como un usuario ni operar una cuenta en su nombre.
- Puede suspender cuentas, usuarios o carteles por abuso, fraude o incumplimiento. Las suspensiones deben poder apelarse.
- Toda acción administrativa relevante queda registrada con actor, acción, entidad y fecha/hora.

## 3. Reglas centrales y casos límite

- **URL permanente:** cada cartel tiene una URL/identificador estable. Cambiar el destino de Google no cambia el QR/NFC.
- **Estados:** sin reclamar, reclamado/configurado, activo, retirado y recuperado deben tener comportamientos claros. Un cartel retirado muestra un estado desactivado; al recuperarlo vuelve a funcionar con su configuración previa.
- **Reclamo:** el comercio recibe un enlace único, inicia sesión o se registra y confirma el cartel con «Agregar cartel». Si todavía no fue reclamado, el primer escaneo debe conducir al flujo de configuración previsto.
- **Propiedad del fabricante:** el primer usuario que reclama el espacio del fabricante se convierte en propietario principal. Los demás integrantes se incorporan mediante invitación.
- **Carteles de fabricante:** son ilimitados para el comercio receptor y no consumen el cupo de carteles propios.
- **Carteles propios:** el plan gratuito del comercio incluye un cartel propio; los adicionales dependen del plan comercial contratado.
- **Baja o cambio de plan:** nunca se borran carteles, clientes, datos ni historial por cancelar o bajar de plan. Las funciones pagas se conservan hasta el fin del período ya abonado; al terminar, se aplican los límites del plan vigente. No se interrumpe el funcionamiento de carteles existentes.
- **Fabricantes sobre el límite:** si el plan baja y la cuenta supera el límite permitido, puede seguir administrando lo existente, pero no sumar nuevos clientes hasta volver al límite o mejorar el plan.
- **Analítica honesta:** los escaneos son interacciones, no reseñas confirmadas. No se deben presentar escaneos como reseñas generadas ni inventar conversiones. Solo se muestran métricas de Google que la integración realmente pueda obtener.
- **Privacidad:** no se recopilan datos personales del cliente final para permitir el escaneo. Los fabricantes no ven analítica privada de comercios.
- **Google:** la conexión usa autorización del titular del comercio. Si Google revoca permisos, la integración falla o limita consultas, se informa el estado y se permite reconectar. En el flujo actual se selecciona una ubicación por comercio; multiubicación queda pendiente de definición.
- **Sin review gating:** no se filtra quién puede publicar reseñas en Google según su satisfacción. Tábora no debe bloquear ni desalentar reseñas negativas.
- **Suscripciones:** Mercado Pago es la pasarela prevista. Cancelaciones y bajas se aplican al final del período contratado. Los cambios de plan, cobros fallidos, renovaciones y comprobantes deben reflejar únicamente estados confirmados por la integración real.

## 4. Planes y modelo comercial

### Fabricantes
Se prevén tres niveles con precios de referencia:
- Emprendedor: **$14.999 ARS/mes**.
- Intermedio: **$24.999 ARS/mes**.
- Profesional: **$34.999 ARS/mes**, plan destacado, con clientes y carteles ilimitados.

Los planes inferiores se limitarán por cantidad de **clientes**, no por cantidad de carteles. Los límites exactos y las funciones diferenciales deben definirse antes de cerrar el alcance comercial. El código actual presenta un modelo distinto de cupos por carteles y paquetes extra; debe reconciliarse con esta regla acordada.

### Comercios
- Gratis: un cartel propio; puede recibir carteles de fabricantes sin límite y usar funciones básicas.
- Premium: referencia de **$2.999 ARS/mes**, con conexión a Google Business Profile, estadísticas ampliadas, gestión de equipo y otras funciones pagas a consolidar.

Los beneficios exactos para comercios independientes y asociados a fabricantes, así como cualquier reparto de ingresos entre fabricante y Tábora, quedan pendientes. La referencia previa de $2.000 para fabricante y $999 para Tábora no se considera aprobada.

## 5. Por ahora no

- Sistema propio de reseñas dentro de Tábora.
- Responder reseñas de Google desde Tábora.
- Menús, pedidos, delivery, reservas, catálogo, wallet, puntos o fidelización.
- Review gating o selección de reseñas según satisfacción.
- Promociones y códigos de descuento para fabricantes.
- Permisos personalizados por acción.
- Automatización de dominios propios de fabricantes y escritura NFC directa desde navegador, salvo que se prioricen expresamente después del MVP.
- Mercado Tábora / marketplace mayorista: fuera del producto Tábora Reviews.

## 6. Cómo sé que está lista

El MVP se considerará listo cuando se puedan probar, como mínimo, estos recorridos de punta a punta:

1. Un fabricante se registra, crea su organización, invita a un integrante y administra clientes y carteles.
2. Un fabricante entrega un cartel; el comercio lo reclama y lo ve en su panel.
3. Un comercio independiente crea su cartel propio dentro del límite de su plan.
4. Un QR y un NFC válidos redirigen directamente a Google; cambiar el destino no cambia la URL corta.
5. Los escaneos QR/NFC se registran y se reflejan en estadísticas sin presentarse como reseñas confirmadas.
6. Retirar, recuperar y reemplazar carteles respeta identidad, historial, permisos y reglas de retención.
7. Un comercio conecta y desconecta Google Business Profile, selecciona una ubicación y ve solo datos disponibles y autorizados.
8. Un usuario de un comercio no puede consultar datos de otro comercio; un fabricante no puede consultar analítica privada.
9. Administración puede consultar, suspender y restaurar sin actuar como el usuario; las acciones quedan auditadas.
10. Una baja de plan no borra datos ni interrumpe carteles y los cambios se aplican en la fecha acordada.
11. Los errores de red, permisos, Google, pagos y sesiones muestran estados comprensibles y no exponen credenciales ni datos privados.

## 7. Decisiones abiertas que bloquean el cierre del alcance

- Límites y funciones de los planes de fabricantes de $14.999 y $24.999; resolver la contradicción con el cupo de carteles que hoy aparece en el código.
- Beneficios finales del premium de comercios y diferencias entre comercios independientes y asociados a fabricantes.
- Momento de aplicación de una mejora de plan (la baja ya está definida para el siguiente período).
- Si un comercio podrá vincular más de una ubicación de Google Business Profile.
- Formatos de cartel permitidos en cada caso: QR, NFC o ambos, y si hay restricciones por plan.
- Criterios y umbrales de alertas de reputación; las alertas internas existentes de primera interacción e inactividad no equivalen todavía a alertas de caída de calificación o reseñas negativas.
- Confirmar alcance MVP de canales adicionales, reportes programados y QR individual para personal, ya que aparecen en el código pero no forman parte de las reglas comerciales principales.

**Nota:** este documento describe el producto acordado y distingue reglas ya definidas de decisiones abiertas. No implica que todas las funciones estén implementadas ni que los flujos externos (Google/Mercado Pago) estén validados en producción.
