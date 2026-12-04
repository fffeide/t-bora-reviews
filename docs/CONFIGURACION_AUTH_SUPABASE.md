# Configuración de Supabase Auth — Tábora Reviews

**Proyecto:** `tabora-reviews` (`nufzevuflnunipemqwbo`)  
**Estado:** pendiente de configuración manual en Dashboard; todavía no se habilita en producción.

## 1. SMTP de Resend

En Supabase Dashboard → Authentication → Emails → SMTP Settings:

- Activar custom SMTP.
- Host: `smtp.resend.com`.
- Puerto: `465` (TLS) o `587` (STARTTLS).
- Usuario SMTP: `resend`.
- Contraseña: una API key de Resend con permiso de envío.
- Sender name: `Tábora Reviews`.
- Sender email: una dirección de `tabora.ar` verificada en Resend.

No guardar la contraseña SMTP ni la API key en GitHub, en el frontend ni en este documento. La clave debe cargarse directamente en el panel de Supabase. No reutilizar ni copiar secretos de producción en el repositorio.

Documentación: https://supabase.com/docs/guides/auth/auth-smtp

## 2. OTP por email

En Authentication → Providers → Email:

- Mantener habilitado email.
- Activar confirmación de email para altas nuevas.
- OTP length: 6 dígitos.
- OTP expiry: 600 segundos (10 minutos), para conservar el comportamiento actual de Reviews.
- En la plantilla de email de confirmación/OTP, usar `{{ .Token }}` como código visible. No dejar solamente el enlace `{{ .ConfirmationURL }}`, porque el producto usa ingreso mediante código de seis dígitos.

Supabase documenta el token OTP como `{{ .Token }}`: https://supabase.com/docs/guides/auth/auth-email-templates

## 3. URL Configuration

En Authentication → URL Configuration:

- Site URL: `https://reviews.tabora.ar`.
- Agregar como Redirect URL únicamente los dominios reales de la aplicación y el host de preview que se utilice para QA.
- No agregar comodines amplios ni dominios que no estén bajo control de Tábora.

Documentación: https://supabase.com/docs/guides/auth/redirect-urls

## 4. Variables del Worker (cuando se habilite el adaptador)

Configurar en Cloudflare Worker Secrets/Variables, nunca en archivos versionados:

- `SUPABASE_URL=https://nufzevuflnunipemqwbo.supabase.co`
- `SUPABASE_ANON_KEY`: clave publicable del proyecto.
- `SUPABASE_SERVICE_ROLE_KEY`: secreto server-side, solo para el Worker.
- `AUTH_PROVIDER`: mantener ausente o en `d1` hasta completar pruebas de staging; recién después se habilitará el modo Supabase.

La clave service role nunca se incorpora a Vite, HTML, JavaScript del navegador, repositorio ni logs. Las operaciones normales de usuario deben usar el access token de Supabase para que PostgreSQL aplique RLS. Las operaciones server-only deben validar actor, rol y tenant antes de usar service role.

## 5. Pruebas obligatorias antes de activar

- Registro nuevo: recibe OTP, confirma email y crea perfil/tenant/membership una sola vez.
- Login existente: `create_user=false`; no debe crear cuentas duplicadas.
- OTP incorrecto, vencido y reutilizado: rechazo correcto.
- Refresh: rotación del refresh token y cookies HttpOnly/Secure/SameSite=Lax.
- Logout: revoca sesión y limpia ambas cookies.
- Invitación: acepta solo si token vigente, no usado y rol compatible.
- Aislamiento RLS: comercio A no ve B; fabricante no ve scans privados; staff no puede cambiar destino ni propiedad.
- Resend: entrega real, remitente verificado y plantillas correctas.

**No hacer todavía:** no activar Supabase Auth en el Worker de producción, no cambiar el login público, no migrar sesiones activas y no invalidar las sesiones D1 hasta completar estas pruebas.
