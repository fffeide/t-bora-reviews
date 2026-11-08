# Configuración de Google Business Profile OAuth

Esta guía habilita la conexión de una ficha de Google Business Profile con Tábora Reviews.

## 1. URL de retorno obligatoria

Registrar exactamente esta URI autorizada en el cliente OAuth de Google:

`https://reviews.tabora.ar/api/oauth/google/callback`

No usar la URL de preview ni el dominio raíz. La URI debe coincidir carácter por carácter con la configurada en Cloudflare.

## 2. Proyecto de Google Cloud

En Google Cloud Console:

1. Seleccionar o crear el proyecto que será propietario de la integración.
2. Habilitar las APIs de Google Business Profile necesarias para administrar cuentas, consultar ubicaciones y leer reseñas:
   - Business Profile Account Management API
   - Business Profile Business Information API
   - Google My Business API
3. Configurar la pantalla de consentimiento OAuth. Si la aplicación está en modo de prueba, agregar las cuentas autorizadas como usuarios de prueba.
4. Crear un OAuth Client ID de tipo **Web application**.
5. Agregar la URI de retorno de la sección 1 en **Authorized redirect URIs**.
6. Guardar el Client ID y el Client Secret. No incluirlos en GitHub, el frontend, archivos .env versionados ni mensajes públicos.

Google puede exigir verificación de la aplicación para permitir el uso público del alcance `https://www.googleapis.com/auth/business.manage`. Hasta completar los requisitos que Google solicite, limitar la prueba a usuarios de prueba autorizados.

## 3. Secretos de Cloudflare

En el Worker `taborareviews` (entorno Production), configurar estos secretos:

- `GOOGLE_CLIENT_ID`: Client ID de tipo Web application.
- `GOOGLE_CLIENT_SECRET`: Client Secret correspondiente.
- `GOOGLE_TOKEN_ENCRYPTION_KEY`: clave aleatoria de 32 bytes, codificada en Base64 estándar.

La clave de cifrado debe generarse con un generador criptográficamente seguro. Ejemplo local con OpenSSL:

```bash
openssl rand -base64 32
```

Guardar el resultado directamente como secreto de Cloudflare. No pegarlo en el repositorio, en tickets ni en conversaciones. No regenerar esta clave después de que existan tokens cifrados: perderla impide descifrarlos y obliga a que cada comercio vuelva a autorizar Google.

El Worker ya tiene `APP_BASE_URL=https://reviews.tabora.ar`; por eso construye la URI de callback automáticamente. No hace falta configurar `GOOGLE_REDIRECT_URI` salvo que se decida usar otra URL de retorno.

## 4. Flujo de prueba

Con los tres secretos cargados y las APIs habilitadas:

1. Ingresar a Tábora Reviews con una cuenta titular de un comercio activo.
2. Abrir la tarjeta **Google Business Profile**.
3. Pulsar **Conectar con Google** y aceptar el alcance solicitado.
4. Elegir una cuenta de Google Business Profile.
5. Elegir una ubicación que pertenezca a esa cuenta.
6. Confirmar que se muestre el nombre de la ubicación y que se consulten la calificación y el total de reseñas.

La aplicación solicita acceso de lectura; no publica respuestas ni modifica la ficha.

## 5. Diagnóstico

- `GOOGLE_OAUTH_NOT_CONFIGURED`: falta uno o más secretos, o la clave no decodifica a exactamente 32 bytes.
- Error `redirect_uri_mismatch`: la URI autorizada en Google no coincide exactamente con la URI de retorno de la sección 1.
- `GOOGLE_ACCESS_DENIED`: revisar que las APIs estén habilitadas, que la cuenta tenga permisos sobre la ficha y que el usuario esté autorizado en la pantalla de consentimiento.
- `GOOGLE_REAUTH_REQUIRED`: revocar y volver a conectar la cuenta.
- Si la aplicación está en modo de prueba, solo podrán autorizarla los usuarios de prueba configurados.

## Seguridad

El backend utiliza state aleatorio de un solo uso, PKCE, expiración de 10 minutos, rate limiting, sesión autenticada y cifrado AES-GCM de los refresh tokens en D1. Los secretos se almacenan como bindings secretos del Worker. Nunca registrar tokens, códigos OAuth, Client Secrets ni claves de cifrado.
