/**
 * Tábora Reviews — Información legal centralizada.
 * Textos legales del servicio. La identidad legal del operador debe completarse
 * antes de publicar estos documentos como definitivos.
 */

export const LEGAL_CONFIG = {
  PRODUCTO: 'Tábora Reviews',
  TITULAR: 'Tábora Reviews',
  DOMICILIO: 'República Argentina',
  WHATSAPP_SOPORTE: '+54 9 11 7341-5385',
  FECHA_ACTUALIZACION: '8 de noviembre de 2026',
  AUTORIDAD_DATOS: 'Agencia de Acceso a la Información Pública (AAIP)',
};

export interface LegalDocument {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  badge: string;
  markdownContent: string;
}

const badge = 'Información del servicio';

export const LEGAL_DOCUMENTS: Record<string, LegalDocument> = {
  eula: {
    id: 'eula',
    slug: 'eula',
    title: 'Acuerdo de Licencia de Usuario Final (EULA)',
    subtitle: 'Licencia de uso del software Tábora Reviews',
    badge,
    markdownContent: `
# Acuerdo de Licencia de Usuario Final (EULA)

**Última actualización: [FECHA]**

## 1. Titular y aceptación
Este Acuerdo de Licencia de Usuario Final (“EULA”) regula la licencia de uso del software Tábora Reviews (“Software”), operado bajo el nombre comercial **Tábora Reviews** desde la República Argentina. Al instalar, acceder, crear una cuenta o utilizar el Software, la persona usuaria acepta este EULA y las Condiciones del Servicio y la Política de Privacidad.

## 2. Licencia otorgada
Mientras la cuenta se encuentre habilitada y se cumplan las condiciones aplicables, Tábora concede una licencia limitada, no exclusiva, no transferible, revocable y sin derecho a sublicenciar para acceder y utilizar el Software con fines legítimos de gestión de un comercio o de las actividades autorizadas de un fabricante o colaborador.

La licencia no implica venta ni transferencia del Software, su código fuente, marcas, diseño, interfaces o derechos de propiedad intelectual.

## 3. Uso permitido
El Software puede utilizarse únicamente para las funciones habilitadas en la cuenta y el plan correspondiente, como administrar comercios y carteles, consultar métricas autorizadas de Google Business Profile, gestionar enlaces QR/NFC y revisar estadísticas propias del espacio de trabajo.

La persona usuaria debe contar con autorización para representar al comercio, administrar sus perfiles digitales y conectar cuentas o ubicaciones de terceros.

## 4. Restricciones
No está permitido:
- Copiar, modificar, distribuir, alquilar, sublicenciar, vender o explotar comercialmente el Software fuera de las autorizaciones expresas.
- Descompilar, realizar ingeniería inversa o intentar obtener el código fuente, salvo cuando una norma imperativa lo permita.
- Eludir controles de autenticación, límites técnicos, permisos o medidas de seguridad.
- Introducir malware, automatizaciones abusivas o código destinado a afectar el servicio.
- Acceder a datos de otros comercios, usuarios o fabricantes sin autorización.
- Utilizar el Software para actividades ilícitas, fraude, suplantación o manipulación de reseñas contraria a las políticas de Google.

## 5. Cuenta y seguridad
La persona usuaria debe tener al menos 18 años o capacidad legal suficiente, mantener actualizados sus datos y proteger sus credenciales. Es responsable de la actividad realizada desde su cuenta y debe informar de inmediato cualquier acceso no autorizado. Tábora puede suspender sesiones o cuentas cuando resulte necesario para proteger el servicio o cumplir la ley.

## 6. Integraciones y servicios de terceros
Algunas funciones dependen de Google Business Profile, Cloudflare, Resend u otros proveedores. Cada integración se utiliza conforme a los permisos concedidos y a las condiciones del proveedor. Tábora Reviews es independiente y no está afiliada, patrocinada ni respaldada por Google LLC. El usuario puede revocar el acceso de Google desde su Cuenta de Google.

## 7. Datos y privacidad
El tratamiento de datos personales, los datos de Google, los plazos de conservación y las solicitudes de eliminación se describen en la **Política de Privacidad** publicada en **/privacy**. El usuario conserva los derechos que tenga sobre los datos y contenidos que carga y autoriza su procesamiento técnico en la medida necesaria para prestar las funciones solicitadas.

## 8. Actualizaciones, disponibilidad y soporte
Tábora puede publicar actualizaciones, corregir errores o modificar funciones por motivos técnicos, de seguridad o normativos. No se garantiza disponibilidad ininterrumpida ni compatibilidad permanente con servicios externos. El soporte se brinda por WhatsApp: **[WHATSAPP]**.

## 9. Suspensión y terminación de la licencia
La licencia termina cuando la cuenta se cierra, se elimina o se suspende de forma definitiva. Tábora podrá suspender el acceso ante incumplimientos, riesgos de seguridad, requerimientos legales o uso abusivo. La terminación no afecta los derechos que la persona usuaria tenga sobre sus propios datos ni las obligaciones de conservación que correspondan.

## 10. Propiedad intelectual
El Software y sus componentes son propiedad de Tábora o de sus licenciantes. Todos los derechos no concedidos expresamente en este EULA quedan reservados. Las marcas y servicios de terceros pertenecen a sus respectivos titulares.

## 11. Garantías y responsabilidad
El Software se ofrece con las funciones y disponibilidad vigentes al momento del uso. En la medida permitida por la ley, Tábora no garantiza que los servicios de terceros permanezcan disponibles o sin cambios. Nada de este EULA limita derechos irrenunciables de consumidores ni responsabilidades que no puedan excluirse legalmente.

## 14. Ley aplicable y contacto
Este EULA se rige por las leyes de la República Argentina, respetando las normas imperativas y de protección al consumidor que correspondan. Para consultas o reclamos, contactar exclusivamente por WhatsApp: **[WHATSAPP]**.
    `,
  },

  terminos: {
    id: 'terminos',
    slug: 'terminos',
    title: 'Términos y Condiciones',
    subtitle: 'Condiciones de acceso y uso de Tábora Reviews',
    badge,
    markdownContent: `
# Términos y Condiciones de Tábora Reviews

**Última actualización: [FECHA]**

## 1. Identificación y aceptación
Tábora Reviews (en adelante, el “Servicio”) es una plataforma digital operada por **[TITULAR]**, con domicilio en **[DOMICILIO]** (en adelante, la “Responsable”). Al marcar la casilla correspondiente y pulsar el botón de creación de cuenta, la persona usuaria presta su aceptación expresa de estos Términos y de la Política de Privacidad. Sin esa aceptación no se habilita el alta. El uso posterior del Servicio queda sujeto a la versión vigente.

Si una persona utiliza el Servicio en nombre de un comercio o empresa, declara contar con autorización suficiente para hacerlo y para vincular los recursos digitales de ese negocio.

## 2. Qué hace Tábora Reviews
Tábora Reviews ofrece herramientas para que los comercios gestionen su presencia y consulten información de sus perfiles de Google Business Profile, incluyendo la conexión autorizada de una cuenta, la selección de una ubicación y la visualización de métricas disponibles, como la calificación promedio y la cantidad de reseñas. Según las funciones habilitadas, también puede ofrecer carteles o enlaces QR/NFC que redirigen a los clientes a destinos configurados por el comercio y registran estadísticas de interacción, como el cartel o canal utilizado y la fecha.

Las funciones disponibles pueden cambiar, mejorarse, limitarse o discontinuarse por razones técnicas, de seguridad, disponibilidad de proveedores o cambios en servicios de terceros. No se garantiza la disponibilidad ininterrumpida ni que Google mantenga sin cambios sus APIs o funcionalidades.

## 3. Cuenta y responsabilidades del usuario
El usuario debe proporcionar información veraz, mantener actualizados sus datos de acceso y proteger sus credenciales. Es responsable de toda actividad realizada desde su cuenta y debe avisar sin demora si sospecha un acceso no autorizado.

El usuario solo puede conectar cuentas y ubicaciones de Google sobre las que tenga derechos o autorización. No debe compartir credenciales de Google con Tábora Reviews: la autorización se realiza mediante el flujo oficial de Google.

## 4. Integración con Google
La conexión con Google requiere que el usuario otorgue autorización mediante OAuth y puede estar sujeta a los permisos, disponibilidad, revisión y políticas de Google. El usuario puede revocar el acceso desde su cuenta de Google o desconectar la integración desde las funciones disponibles en el Servicio.

Tábora Reviews es un servicio independiente y **no está afiliado, patrocinado ni respaldado por Google LLC**. Google y Google Business Profile son marcas de sus respectivos titulares. El uso de datos obtenidos mediante APIs de Google también está sujeto a las condiciones y políticas de Google.

## 5. Roles y responsabilidades

**Comercios.** El titular o administrador del comercio puede gestionar su espacio, vincular sus perfiles autorizados, administrar carteles asignados, consultar estadísticas y habilitar accesos de colaboradores. Debe mantener actualizados sus datos, tener autorización sobre los perfiles que conecta, colocar los carteles de forma transparente y utilizar los enlaces sin engañar, presionar ni condicionar beneficios a la publicación de reseñas. Es responsable de la información, productos, servicios y comunicaciones que ofrece a sus clientes.

**Fabricantes.** El fabricante puede administrar su taller, su marca, sus comercios vinculados, carteles, lotes y colaboradores dentro de los permisos de su plan. Solo puede acceder a la información de comercios vinculados y a los datos que el sistema le habilite. No puede consultar credenciales, información privada ni espacios ajenos. Debe fabricar, describir y comercializar los productos físicos conforme a la ley y a los acuerdos que celebre con cada comprador.

**Todos los usuarios.** Está prohibido utilizar el Servicio para actividades ilícitas, vulnerar derechos de terceros, acceder a cuentas sin autorización, interferir con la seguridad o disponibilidad de la plataforma, eludir límites técnicos o manipular reseñas.

## 6. Carteles físicos y canales externos

Tábora Reviews provee software para administrar enlaces, códigos QR/NFC y estadísticas. No fabrica, inspecciona, almacena, despacha ni vende por sí misma los carteles físicos que un fabricante comercialice por su cuenta. Las condiciones de fabricación, materiales, calidad, entrega, instalación, garantía, devoluciones, cobros, facturación y atención posventa corresponden al fabricante y al comprador que contraten entre sí.

Si un fabricante ofrece carteles en Mercado Libre, redes sociales, tiendas propias u otros canales externos, Tábora Reviews no interviene en esa operación ni es parte de la compraventa. No responde por publicaciones, cobros, envíos, demoras, garantías, devoluciones, contracargos o disputas de esas operaciones, sin perjuicio de las responsabilidades que legalmente no puedan excluirse.

## 7. Plataformas de terceros y reseñas

El uso de Google Business Profile, Google Maps y cualquier otra plataforma externa queda sujeto a sus propios términos, políticas, controles y decisiones. El usuario es responsable de utilizar los carteles de forma compatible con esas reglas. Tábora Reviews no controla ni garantiza la publicación, permanencia o visibilidad de reseñas, ni puede impedir que un tercero limite, suspenda o cierre un perfil por decisiones propias o por un uso contrario a sus políticas. Tábora Reviews no está afiliada, patrocinada ni respaldada por Google LLC.

## 8. Disponibilidad, cambios y soporte
El Servicio depende de infraestructura y proveedores externos. Pueden producirse interrupciones por mantenimiento, incidentes, conectividad, cambios de APIs o causas ajenas al control de la Responsable. Se procurará restablecer el funcionamiento en un plazo razonable, sin prometer un nivel de disponibilidad específico.

Las consultas y solicitudes de soporte se reciben exclusivamente por WhatsApp en **[WHATSAPP]**.

## 9. Planes, precios y pagos
Las condiciones económicas aplicables, si las hubiera, se informarán antes de contratar un plan. No se realizará ningún cargo sin que el usuario haya podido conocer y aceptar previamente el precio, la periodicidad y las condiciones correspondientes. Si el Servicio ofrece una etapa gratuita o beta, sus condiciones se comunicarán de forma expresa.

## 10. Suspensión y finalización
La Responsable podrá limitar o suspender el acceso cuando resulte razonablemente necesario para proteger la seguridad, cumplir la ley, responder a un uso abusivo o atender una obligación de un proveedor externo. Cuando sea posible, se informará al usuario y se procurará permitirle resolver la causa.

El usuario puede dejar de utilizar el Servicio y solicitar la baja de su cuenta y la eliminación de sus datos mediante el canal de contacto indicado, sujeto a las obligaciones legales de conservación y a los plazos técnicos razonables.

## 11. Propiedad intelectual
La plataforma, su diseño, software, marcas, textos y demás elementos propios pertenecen a sus titulares o licenciantes. Estos Términos no transfieren al usuario derechos de propiedad intelectual sobre dichos elementos. El usuario conserva los derechos que tenga sobre sus propios contenidos y datos.

## 12. Responsabilidad
En la medida permitida por la legislación aplicable, la Responsable no será responsable por interrupciones o cambios de servicios de terceros, decisiones de Google, información incorrecta proporcionada por el usuario ni daños derivados de un uso contrario a estos Términos. Nada de lo aquí previsto limita derechos irrenunciables reconocidos por la normativa aplicable.

## 13. Modificaciones
Estos Términos podrán actualizarse para reflejar cambios del Servicio, legales o técnicos. La versión vigente indicará su fecha de actualización. Cuando un cambio afecte de manera sustancial el uso del Servicio, se procurará comunicarlo por medios razonables.

## 14. Ley aplicable y contacto
Estos Términos se interpretan conforme a las leyes de la República Argentina. Cualquier controversia será sometida a las autoridades y tribunales que resulten competentes conforme a la normativa aplicable, sin limitar derechos de consumidores o usuarios que sean irrenunciables.

Para consultas, ejercicio de derechos o solicitudes relacionadas con el Servicio, contactar por WhatsApp: **[WHATSAPP]**.
    `,
  },

  privacidad: {
    id: 'privacidad',
    slug: 'privacidad',
    title: 'Política de Privacidad',
    subtitle: 'Tratamiento de datos personales y datos de Google en Tábora Reviews',
    badge,
    markdownContent: `
# Política de Privacidad de Tábora Reviews

**Última actualización: [FECHA]**

## 1. Responsable del tratamiento
El servicio Tábora Reviews es administrado desde la República Argentina. El operador responsable debe identificarse mediante los datos legales y de contacto publicados en esta página. Para consultas, solicitudes de acceso, rectificación o supresión, el canal de contacto es WhatsApp **[WHATSAPP]**.

Esta política explica qué información se trata, para qué se utiliza y qué opciones tiene cada persona. Se aplica al sitio, las cuentas y las funciones de Tábora Reviews.

## 2. Datos que podemos tratar
Según las funciones que utilice cada persona, podemos tratar:
- **Datos de cuenta:** nombre, dirección de correo electrónico, credenciales de autenticación protegidas y datos técnicos necesarios para mantener la sesión.
- **Datos del comercio:** nombre del negocio, correo electrónico y teléfono de contacto, categoría y enlace público de reseñas u otros datos que el administrador cargue.
- **Datos de colaboradores:** nombre, función y código interno cuando el comercio utiliza herramientas de gestión de colaboradores.
- **Datos de actividad del servicio:** registros de uso de funciones, interacciones con carteles o enlaces QR/NFC, identificador del cartel, canal y fecha/hora, además de estadísticas agregadas por comercio. La aplicación no guarda la IP de quien escanea; el proveedor de infraestructura puede procesar IP, navegador y datos técnicos de conexión para entregar el sitio y protegerlo.
- **Datos de Google Business Profile:** identificadores de cuenta y ubicación seleccionadas, credenciales de autorización necesarias para mantener la conexión y métricas que la API permita consultar, como calificación promedio y cantidad de reseñas.

No solicitamos ni almacenamos las contraseñas de Google. La autorización se realiza en Google mediante OAuth. La funcionalidad actual de integración consulta métricas agregadas; no está diseñada para almacenar el texto de las reseñas ni la identidad de quienes las escribieron.

## 3. Para qué usamos los datos
Utilizamos los datos para:
- Crear y administrar cuentas y espacios de trabajo de comercios.
- Autenticar usuarios, verificar direcciones de correo y proteger las cuentas.
- Conectar, mantener y desconectar la integración con Google Business Profile.
- Mostrar las métricas disponibles para las ubicaciones que el usuario autorizó.
- Proporcionar funciones de gestión, reportes y estadísticas que el usuario haya habilitado.
- Enviar mensajes transaccionales necesarios para el acceso, la seguridad y el funcionamiento del Servicio.
- Detectar, investigar y prevenir abuso, fraude, incidentes y fallas técnicas.
- Cumplir obligaciones legales y responder solicitudes válidas de autoridades competentes.

No vendemos datos personales. No utilizamos los datos obtenidos de Google para publicidad ni para crear perfiles publicitarios.

## 4. Datos de Google y uso limitado
Cuando el usuario conecta Google Business Profile, Tábora Reviews recibe los permisos que el usuario concede mediante la pantalla oficial de consentimiento de Google. El acceso se limita a las funciones que el usuario solicita dentro del Servicio.

Los datos obtenidos de Google se utilizan únicamente para proporcionar y mejorar las funciones visibles de Tábora Reviews relacionadas con la gestión y consulta de métricas del perfil comercial, de acuerdo con las políticas aplicables de Google. No se venden, alquilan ni utilizan para publicidad.

Las credenciales de acceso de actualización (tokens OAuth) se cifran antes de almacenarse. El usuario puede desconectar la integración desde el Servicio cuando esa opción esté disponible o revocar el acceso desde su cuenta de Google. La desconexión impide futuras consultas autorizadas; la eliminación de los datos asociados se tramita conforme a esta política y a las obligaciones legales aplicables.

## 5. Cookies, sesiones y seguridad
El Servicio utiliza mecanismos técnicos necesarios para iniciar sesión, mantener sesiones y proteger las operaciones. El panel de preferencias guarda en el almacenamiento local del navegador la elección de aceptar o rechazar herramientas opcionales, junto con la fecha y la versión del aviso. Actualmente no se cargan herramientas de analítica ni publicidad: aceptar o rechazar solo registra la preferencia y no activa rastreadores. La sesión de acceso utiliza una cookie técnica protegida, necesaria para mantener la autenticación.

Las contraseñas de las cuentas se almacenan mediante derivación criptográfica y no en texto plano. Las credenciales OAuth de Google se cifran antes de guardarse. Se aplican medidas técnicas y organizativas razonables, aunque ningún sistema conectado a Internet puede garantizar seguridad absoluta.

Las sesiones de autenticación tienen una duración configurada de hasta catorce (14) días y los enlaces mágicos de acceso vencen a los quince (15) minutos. Estos plazos pueden modificarse por razones de seguridad.

## 6. Proveedores y comunicaciones a terceros
Para prestar el Servicio podemos utilizar proveedores tecnológicos que procesan información por cuenta nuestra:
- **Cloudflare:** alojamiento y ejecución de la aplicación, almacenamiento de datos y medidas de seguridad e infraestructura.
- **Resend:** envío de correos electrónicos transaccionales, como códigos de acceso y avisos operativos.
- **Google Fonts:** entrega de hojas de estilo y archivos tipográficos. Cuando las fuentes se solicitan desde los servidores de Google, el navegador transmite a esos dominios la dirección IP y datos técnicos de la solicitud, como agente de usuario y página de referencia.
- **Google:** autenticación y acceso a los recursos de Google Business Profile que el usuario autorice.

Estos proveedores pueden tratar datos técnicos necesarios para prestar sus servicios, conforme a sus propias condiciones y políticas. También podremos comunicar información cuando sea necesario para cumplir la ley, responder a una orden válida o proteger derechos y seguridad.

## 7. Conservación: cuánto tiempo guardamos la información
Aplicamos los siguientes plazos que están configurados actualmente:
- **Sesiones de acceso:** hasta catorce (14) días; se eliminan antes si el usuario cierra sesión o solicita la eliminación de su cuenta.
- **Enlaces mágicos:** quince (15) minutos; los enlaces usados o vencidos se eliminan mediante la limpieza programada.
- **Estados temporales de OAuth:** dejan de ser válidos a los diez (10) minutos; los estados usados o vencidos se eliminan al iniciar un nuevo flujo de autorización.
- **Métricas de Google:** la respuesta agregada puede reutilizarse desde caché durante cinco (5) minutos. El registro guardado se conserva mientras la integración siga conectada y se elimina al desconectarla o al procesar la eliminación de la cuenta que la conectó.
- **Interacciones QR/NFC y registros del comercio:** se conservan mientras el cartel y el espacio comercial sigan activos. Cuando un cartel se envía a la papelera, sus interacciones asociadas se eliminan después de treinta (30) días mediante una tarea automática diaria.
- **Datos de cuenta:** se conservan mientras la cuenta esté activa. Al completar una solicitud autenticada de eliminación, las credenciales y sesiones se eliminan y los datos de identidad de la cuenta se anonimizan.

Los registros operativos, comerciales o transaccionales del comercio pueden mantenerse cuando sean necesarios para prestar el servicio, preservar la integridad de estadísticas o cumplir obligaciones legales y resolver reclamos. Las copias de respaldo del proveedor siguen sus ciclos técnicos de rotación; no afirmamos un plazo exacto que no podamos verificar.

## 8. Cómo solicitar la eliminación de datos
Una persona con sesión iniciada puede usar el botón **“Eliminar mi cuenta y datos personales”** que aparece al final de esta página. La operación elimina las sesiones, enlaces de acceso, membresías y credenciales locales de Google asociadas al usuario; intenta revocar los tokens ante Google; y anonimiza el nombre, correo y credenciales de la cuenta. Si el correo personal también figura como correo de contacto de un comercio asociado, se reemplaza por una dirección técnica no operativa. Los registros propios del comercio que deban conservarse no se borran automáticamente.

Si no podés ingresar, escribí por WhatsApp a **[WHATSAPP]**. Verificaremos tu identidad antes de tramitar la solicitud. También podés revocar el acceso de Tábora desde la configuración de seguridad de tu Cuenta de Google. Si Google no acepta la revocación automática, la eliminación local de las credenciales impide que Tábora vuelva a utilizarlas; completá también la revocación desde Google.

De acuerdo con la Ley 25.326 de Protección de los Datos Personales y normas complementarias, las personas pueden solicitar información sobre sus datos y, cuando corresponda, su actualización, rectificación o supresión. La Agencia de Acceso a la Información Pública (AAIP) es el órgano de control de la Ley 25.326 y tiene atribuciones para atender denuncias y reclamos en los términos de la normativa vigente.

## 9. Ejercicio de derechos

Para ejercer los derechos de acceso, rectificación, actualización o supresión, escribí al canal de contacto indicado en esta política e identificá el dato y la solicitud. Podremos pedir información razonable para verificar tu identidad. Según la Ley 25.326, el pedido de acceso debe responderse dentro de diez (10) días corridos; los pedidos de rectificación, actualización o supresión, cuando correspondan, dentro de cinco (5) días hábiles. La supresión puede estar limitada cuando exista una obligación legal de conservar datos o se afecten derechos de terceros. También podés presentar un reclamo ante la Agencia de Acceso a la Información Pública (AAIP).

Los mensajes comerciales solo se enviarán cuando exista una base válida y, cuando corresponda, consentimiento. Podés pedir que dejemos de enviarlos mediante el canal de contacto. Los mensajes indispensables para el acceso, la seguridad y la operación de la cuenta no son publicidad.

## 10. Menores de edad
El Servicio está destinado a personas que actúan en representación de comercios u organizaciones y no está dirigido a menores de edad. Si se detecta que se han incorporado datos personales de un menor sin la autorización que corresponda, se podrá solicitar información adicional y adoptar medidas para su supresión.

## 11. Cambios en esta política
Podremos actualizar esta política para reflejar cambios en el Servicio, los proveedores o la normativa. La versión vigente mostrará la fecha de su última actualización. Si los cambios fueran sustanciales, se procurará informar a los usuarios por medios razonables.

## 12. Contacto
Para consultas sobre privacidad, datos personales, seguridad, baja de cuenta o desconexión de Google, contactar exclusivamente por WhatsApp: **[WHATSAPP]**.
    `,
  },
};
