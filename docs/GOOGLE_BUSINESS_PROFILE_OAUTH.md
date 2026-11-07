# Configurar Google Business Profile OAuth

El flujo queda deshabilitado hasta configurar credenciales y acceso de Google.

1. En Google Cloud Console, seleccionar/crear el proyecto Tábora Reviews.
2. Configurar la pantalla de consentimiento y crear OAuth Client ID tipo Web application.
3. Agregar URI autorizada exacta: `https://reviews.tabora.ar/api/oauth/google/callback`.
4. Habilitar Business Profile Account Management API, Business Information API y Google Business Profile API.
5. Solicitar el scope `https://www.googleapis.com/auth/business.manage`. Google puede exigir aprobación adicional para Business Profile APIs.
6. Configurar `GOOGLE_CLIENT_ID` como variable Worker y `GOOGLE_CLIENT_SECRET` + `GOOGLE_TOKEN_ENCRYPTION_KEY` como secrets.
7. La clave de cifrado debe ser base64url de 32 bytes aleatorios; nunca subirla a Git ni usar prefijo VITE_.
8. Configurar `GOOGLE_REDIRECT_URI=https://reviews.tabora.ar/api/oauth/google/callback` y comprobar coincidencia exacta.
9. Aplicar `0013_google_business_oauth.sql` en D1 staging y probar autorización, cuentas, ubicaciones, métricas y desconexión.
10. Solo después, coordinar aprobación para producción. No desplegar con OAuth activo antes de completar staging.
