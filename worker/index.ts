import { Hono } from 'hono';
import { authenticateRequest, clearedSessionCookie, getAuthRequestId, registerAuthRoutes, setAuthRequestId } from './auth';
import { sendSecurityAlert } from './email';
import { registerGoogleBusinessRoutes, revokeGoogleConnectionsForUser } from './google-business';
import type { SupabaseBindings } from './supabase';

type Env = SupabaseBindings & {
  DB: D1Database;
  KV: KVNamespace;
  ASSETS: Fetcher;
  RESEND_API_KEY?: string;
  MAIL_FROM_REVIEWS?: string;
  MAIL_FROM_SECURITY?: string;
  APP_BASE_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_TOKEN_ENCRYPTION_KEY?: string;
  GOOGLE_REDIRECT_URI?: string;
};

const app = new Hono<{ Bindings: Env }>();

// Security headers are applied after every route, including static assets and SPA fallbacks.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self' https://accounts.google.com",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://copperbridge.org",
  "connect-src 'self'",
  "frame-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "upgrade-insecure-requests",
].join('; ');

app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  setAuthRequestId(c.req.raw, requestId);
  c.header('X-Request-ID', requestId);
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Cross-Origin-Opener-Policy', 'same-origin');
  c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  c.header('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (new URL(c.req.url).pathname.startsWith('/api/')) {
    c.header('Cache-Control', 'no-store');
  }
});

type SecurityAlertStatus = 'sent' | 'deduplicated' | 'failed';

async function securityAlertOnce(env: Env, key: string, subject: string, message: string): Promise<SecurityAlertStatus> {
  try {
    const previous = await env.KV.get(key);
    if (previous === 'sent') return 'deduplicated';
    const result = await sendSecurityAlert(env, subject, message);
    await env.KV.put(key, result.ok ? 'sent' : 'delivery-failed', {
      expirationTtl: result.ok ? 3600 : 300,
    });
    return result.ok ? 'sent' : 'failed';
  } catch {
    // La alerta nunca debe empeorar una falla del servicio.
    return 'failed';
  }
}

// Protección CSRF: las operaciones con sesión solo aceptan el origen exacto del host actual.
app.use('/api/*', async (c, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method)) {
    const origin = c.req.header('Origin');
    const requestOrigin = new URL(c.req.url).origin;
    if (!origin || origin !== requestOrigin) {
      c.executionCtx.waitUntil(securityAlertOnce(
        c.env,
        `security:invalid-origin:${new Date().toISOString().slice(0, 13)}`,
        'Solicitud con origen no permitido',
        `El Worker bloqueó una operación de escritura por no coincidir el origen. Método: ${c.req.method}. Momento: ${new Date().toISOString()}. No se incluyeron IP ni datos personales.`,
      ));
      return c.json({ error: { code: 'INVALID_ORIGIN', message: 'Origen de solicitud no permitido.' } }, 403);
    }
  }
  await next();
});

registerAuthRoutes(app);
registerGoogleBusinessRoutes(app);

app.post('/api/users/:id/onboarded', async (c) => {
  const user = await authenticateRequest(c.req.raw, c.env);
  if (!user) return c.json({ error: { code: 'UNAUTHENTICATED', message: 'Ingresá a tu cuenta para guardar la configuración.' } }, 401);
  if (c.req.param('id') !== user.id) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'No podés modificar el estado de configuración de otra persona.' } }, 403);
  }
  await c.env.DB.prepare('UPDATE users SET has_seen_onboarding = 1 WHERE id = ?').bind(user.id).run();
  return c.json({
    user: {
      id: user.id,
      tenantId: user.tenant_id,
      email: user.email,
      name: user.name,
      role: user.role,
      hasSeenOnboarding: true,
    },
  }, 200, { 'Cache-Control': 'no-store' });
});

// Authenticated, immediate privacy deletion: personal account identifiers are anonymized,
// credentials/sessions are removed, and Google refresh tokens are revoked where possible.
// Commerce records remain only where they are operational records of the business.
app.post('/api/privacy/deletion-request', async (c) => {
  const user = await authenticateRequest(c.req.raw, c.env);
  if (!user) return c.json({ error: { code: 'UNAUTHENTICATED', message: 'Ingresá a tu cuenta para solicitar la eliminación.' } }, 401);
  const platformMembership = await c.env.DB.prepare(
    "SELECT 1 AS found FROM memberships WHERE user_id = ? AND role = 'platform_admin' LIMIT 1"
  ).bind(user.id).first();
  if (platformMembership) {
    return c.json({ error: { code: 'MANUAL_REVIEW_REQUIRED', message: 'Las cuentas de administración de plataforma requieren una solicitud verificada por soporte.' } }, 409);
  }

  const userRow = await c.env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(user.id).first<{ email: string }>();
  if (!userRow?.email) return c.json({ error: { code: 'ACCOUNT_NOT_FOUND', message: 'No se encontró la cuenta.' } }, 404);

  const googleTenants = await revokeGoogleConnectionsForUser(c.env, user.id).catch(() => []);
  const deletionId = crypto.randomUUID();

  await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO privacy_deletion_audit (id, requested_at, completed_at, status) VALUES (?, datetime('now'), datetime('now'), 'completed')"
    ).bind(deletionId),
    c.env.DB.prepare(
      "DELETE FROM google_review_metrics WHERE tenant_id IN (SELECT tenant_id FROM google_business_connections WHERE connected_by_user_id = ?)"
    ).bind(user.id),
    c.env.DB.prepare('DELETE FROM google_business_connections WHERE connected_by_user_id = ?').bind(user.id),
    c.env.DB.prepare('DELETE FROM google_oauth_states WHERE user_id = ?').bind(user.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    c.env.DB.prepare('DELETE FROM magic_link_tokens WHERE user_id = ?').bind(user.id),
    c.env.DB.prepare(
      "UPDATE tenants SET contact_email = 'deleted+' || lower(substr(id, 1, 12)) || '@privacy.invalid' WHERE lower(contact_email) = lower(?) AND id IN (SELECT tenant_id FROM memberships WHERE user_id = ?)"
    ).bind(userRow.email, user.id),
    c.env.DB.prepare(
      "UPDATE tenants SET status = 'paused' WHERE type != 'platform' AND id IN (SELECT tenant_id FROM memberships WHERE user_id = ?) AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = tenants.id AND m.user_id != ?)"
    ).bind(user.id, user.id),
    c.env.DB.prepare('DELETE FROM memberships WHERE user_id = ?').bind(user.id),
    c.env.DB.prepare(
      "UPDATE users SET email = 'deleted+' || lower(substr(id, 1, 12)) || '@privacy.invalid', name = 'Usuario eliminado', password_hash = NULL, email_verified_at = NULL, status = 'suspended' WHERE id = ?"
    ).bind(user.id),
  ]);

  c.header('Set-Cookie', clearedSessionCookie(c.env));
  return c.json({
    success: true,
    deletionId,
    accountAnonymized: true,
    sessionsRevoked: true,
    googleConnectionsRemoved: googleTenants.length,
    message: 'La cuenta y sus datos personales de autenticación fueron eliminados o anonimizados. Los registros operativos del comercio que deban conservarse se mantienen separados.',
  }, 200, { 'Cache-Control': 'no-store' });
});

app.onError(async (error, c) => {
  const requestId = getAuthRequestId(c.req.raw) || crypto.randomUUID();
  const rawName = error instanceof Error ? error.name : 'UnknownError';
  const errorName = /^[A-Za-z0-9_-]{1,64}$/.test(rawName) ? rawName : 'UnknownError';
  const path = new URL(c.req.url).pathname;
  const timestamp = new Date().toISOString();

  // Never log error.message, stack traces, request bodies, credentials, cookies, or tokens.
  console.error(JSON.stringify({
    event: 'worker_unhandled_error', requestId, method: c.req.method,
    path, errorName, timestamp,
  }));

  const alertStatus = await securityAlertOnce(
    c.env,
    `security:worker-error:${timestamp.slice(0, 13)}`,
    'Error interno del Worker de Reviews',
    `Error interno no controlado. Código de seguimiento: ${requestId}. Tipo: ${errorName}. Método: ${c.req.method}. Ruta: ${path}. Momento: ${timestamp}. No se incluyeron datos personales, credenciales ni tokens. El estado indica aceptación de Resend, no entrega final.`,
  );
  c.header('X-Request-ID', requestId);
  const notificationMessage = alertStatus === 'sent'
    ? 'Resend aceptó el envío de un aviso técnico.'
    : alertStatus === 'deduplicated'
      ? 'Ya se había enviado un aviso técnico durante esta hora.'
      : 'No se pudo confirmar el envío del aviso técnico.';
  return c.json({
    error: {
      code: 'INTERNAL_ERROR',
      message: `Ocurrió un error interno. ${notificationMessage} Código: ${requestId}`,
      requestId,
      notificationStatus: alertStatus,
    },
  }, 500);
});

app.get('/healthz', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').first();
    return c.json({ status: 'ok', database: 'ok' });
  } catch {
    c.executionCtx.waitUntil(securityAlertOnce(
      c.env,
      `security:d1-unavailable:${new Date().toISOString().slice(0, 13)}`,
      'Base de datos de Reviews no disponible',
      `El chequeo de salud no pudo consultar D1. Momento: ${new Date().toISOString()}. No se incluyeron datos de usuarios.`,
    ));
    return c.json({ status: 'degraded', database: 'unavailable' }, 503);
  }
});

app.get('/api/healthz', async (c) => c.redirect('/healthz', 307));

app.get('/favicon.ico', (c) => c.body(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0B1030"/><path d="M32 7 38 24 56 25 42 37 47 55 32 45 17 55 22 37 8 25 26 24Z" fill="#FFC21A"/></svg>',
  200,
  { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
));

function isAllowedReviewDestination(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    const path = url.pathname.toLowerCase();
    if (host === 'maps.app.goo.gl' || host === 'g.page') return true;
    if (host === 'search.google.com') return path.startsWith('/local/writereview');
    if (host === 'maps.google.com' || host === 'maps.google.com.ar') return true;
    if (host === 'google.com' || host === 'google.com.ar' || host === 'www.google.com' || host === 'www.google.com.ar') return path === '/maps' || path.startsWith('/maps/');
    return false;
  } catch {
    return false;
  }
}

async function redirectStaff(c: any, shortCode: string) {
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(shortCode)) return null;
  const staff = await c.env.DB.prepare(`
    SELECT s.id AS staff_id, s.tenant_id, t.target_url, t.id AS cartel_id
    FROM business_staff s
    JOIN cartels t ON t.business_id = s.tenant_id AND t.status = 'active'
    WHERE s.short_code = ? AND s.active = 1
      AND (t.qr_enabled = 1 OR t.nfc_enabled = 1)
    ORDER BY t.created_at DESC LIMIT 1
  `).bind(shortCode).first();
  if (!staff || !isAllowedReviewDestination(staff.target_url)) return null;
  c.executionCtx.waitUntil(c.env.DB.prepare(
    "INSERT INTO scans (id, cartel_id, channel, created_at, staff_id) VALUES (?, ?, 'qr', datetime('now'), ?)"
  ).bind(crypto.randomUUID(), staff.cartel_id, staff.staff_id).run().catch(() => securityAlertOnce(
    c.env, `security:staff-scan-write:${new Date().toISOString().slice(0, 13)}`,
    'Falló el registro de una interacción de personal',
    `El Worker no pudo guardar una interacción atribuida a un colaborador. Momento: ${new Date().toISOString()}. No se incluyeron datos personales.`,
  )));
  return new Response(null, { status: 302, headers: {
    Location: staff.target_url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
  }});
}

async function redirectCartel(c: any, shortCode: string) {
  const staffResponse = await redirectStaff(c, shortCode);
  if (staffResponse) return staffResponse;
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(shortCode)) {
    return c.text('Cartel no encontrado', 404);
  }
  const cartel = await (c.env.DB.prepare(
    "SELECT id, business_id, lineage_id, name, target_url, nfc_enabled, qr_enabled FROM cartels WHERE short_code = ? AND status = 'active' LIMIT 1"
  ).bind(shortCode).first() as Promise<{ id: string; business_id: string; lineage_id: string | null; name: string; target_url: string; nfc_enabled: number; qr_enabled: number } | null>);
  const requestedChannel = c.req.query('via');
  const channel = requestedChannel === 'nfc' ? 'nfc' : requestedChannel === 'qr' ? 'qr' : 'unknown';
  if (!cartel || !isAllowedReviewDestination(cartel.target_url) ||
      (channel === 'nfc' && !cartel.nfc_enabled) || (channel === 'qr' && !cartel.qr_enabled) || (channel === 'unknown' && !cartel.nfc_enabled && !cartel.qr_enabled)) {
    return c.text('Cartel no encontrado', 404);
  }
  const scanId = crypto.randomUUID();
  c.executionCtx.waitUntil(
    c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO scans (id, cartel_id, channel, created_at) VALUES (?, ?, ?, datetime('now'))"
      ).bind(scanId, cartel.id, channel),
      c.env.DB.prepare(`
        INSERT OR IGNORE INTO business_alerts
          (id, tenant_id, type, title, message, severity, dedupe_key, created_at)
        SELECT ?, ?, 'first_scan', 'Primera interacción recibida',
          ?, 'info', ?, datetime('now')
        WHERE (
          SELECT COUNT(*)
          FROM scans s
          JOIN cartels related ON related.id = s.cartel_id
          WHERE related.business_id = ?
            AND COALESCE(related.lineage_id, related.id) = ?
            AND s.is_test = 0
        ) = 1
      `).bind(
        crypto.randomUUID(),
        cartel.business_id,
        `El cartel "${cartel.name}" recibió su primera interacción real.`,
        `first-scan:${cartel.lineage_id || cartel.id}`,
        cartel.business_id,
        cartel.lineage_id || cartel.id,
      ),
    ]).catch(() =>
      securityAlertOnce(
        c.env,
        `security:scan-write:${new Date().toISOString().slice(0, 13)}`,
        'Falló el registro de una interacción de Reviews',
        `El Worker no pudo guardar una interacción de un cartel. Momento: ${new Date().toISOString()}. La redirección se completó; no se incluyeron identificadores ni datos personales.`,
      )
    )
  );
  return new Response(null, {
    status: 302,
    headers: {
      Location: cartel.target_url,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}


function makeShortCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  let code = '';

  // Rejection sampling avoids modulo bias while keeping the code cryptographically random.
  while (code.length < 7) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const value of bytes) {
      if (value >= limit) continue;
      code += alphabet[value % alphabet.length];
      if (code.length === 7) break;
    }
  }

  return code;
}

function mapCartel(row: any) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    businessId: row.business_id,
    manufacturerId: row.manufacturer_id || undefined,
    shortCode: row.short_code,
    name: row.name,
    locationDescription: row.location_description || '',
    targetUrl: row.target_url,
    nfcEnabled: Boolean(row.nfc_enabled),
    qrEnabled: Boolean(row.qr_enabled),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at || undefined,
    scansCount: Number(row.scans_count || 0),
    lastScannedAt: row.last_scanned_at || undefined,
    replacedByCartelId: row.replaced_by_cartel_id || undefined,
    replacedCartelId: row.replaced_cartel_id || undefined,
    replacementReason: row.replacement_reason || undefined,
  };
}

async function platformIdentity(c: any) {
  const user = await authenticateRequest(c.req.raw, c.env);
  if (!user || user.role !== 'platform_admin' || user.tenant_type !== 'platform') return null;
  return user;
}

async function businessIdentity(c: any) {
  const user = await authenticateRequest(c.req.raw, c.env);
  if (!user) return null;
  if (!['business_owner', 'business_staff'].includes(user.role) || user.tenant_type !== 'business') {
    c.executionCtx.waitUntil(securityAlertOnce(
      c.env,
      `security:role-denied:${new Date().toISOString().slice(0, 13)}`,
      'Acceso bloqueado por permisos de Reviews',
      `Una sesión autenticada intentó acceder a una operación reservada a comercios. Momento: ${new Date().toISOString()}. No se incluyeron usuario, tenant ni identificadores.`,
    ));
    return null;
  }
  return user;
}


async function businessOwnerIdentity(c: any) {
  const user = await businessIdentity(c);
  return user?.role === 'business_owner' ? user : null;
}

async function manufacturerIdentity(c: any) {
  const user = await authenticateRequest(c.req.raw, c.env);
  if (!user || !['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(user.role) || user.tenant_type !== 'manufacturer') return null;
  return user;
}

async function manufacturerWriteIdentity(c: any) {
  const user = await manufacturerIdentity(c);
  return user && user.role !== 'manufacturer_viewer' ? user : null;
}

async function manufacturerAdminIdentity(c: any) {
  const user = await manufacturerIdentity(c);
  return user?.role === 'manufacturer_admin' ? user : null;
}

// Invitaciones de equipo para comercios. El titular define el rol; nunca se acepta tenant/role arbitrario.
app.post('/api/business/users/invitations', async (c) => {
  const user = await businessOwnerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular del comercio puede invitar colaboradores.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const expiresInHours = Number(body?.expiresInHours);
  if (body?.role !== 'business_staff' || ![0.25, 1, 24, 72, 168].includes(expiresInHours)) {
    return c.json({ error: { code: 'INVALID_INVITATION', message: 'Elegí un vencimiento válido para la invitación.' } }, 400);
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const invitationId = crypto.randomUUID();
  await c.env.DB.prepare(`
    INSERT INTO tenant_invitations (id, tenant_id, created_by_user_id, role, token_hash, expires_at)
    VALUES (?, ?, ?, 'business_staff', ?, datetime('now', ?))
  `).bind(invitationId, user.tenant_id, user.id, tokenHash, `+${expiresInHours * 60} minutes`).run();
  const baseUrl = (c.env.APP_BASE_URL || 'https://reviews.tabora.ar').replace(/\/$/, '');
  return c.json({
    success: true,
    inviteUrl: `${baseUrl}/invitacion/${token}`,
    expiresAt: new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString(),
    role: 'business_staff',
  }, 201, { 'Cache-Control': 'no-store' });
});

app.get('/api/business/users/invitations', async (c) => {
  const user = await businessOwnerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede consultar las invitaciones del comercio.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT id, expires_at, created_at
    FROM tenant_invitations
    WHERE tenant_id = ? AND role = 'business_staff' AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')
    ORDER BY created_at DESC LIMIT 50
  `).bind(user.tenant_id).all<any>();
  return c.json((rows.results || []).map((row: any) => ({
    id: row.id, role: 'staff', expiresAt: row.expires_at, createdAt: row.created_at,
  })), 200, { 'Cache-Control': 'no-store' });
});

app.delete('/api/business/users/invitations/:id', async (c) => {
  const user = await businessOwnerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede revocar invitaciones del comercio.' } }, 403);
  const result = await c.env.DB.prepare(`
    UPDATE tenant_invitations SET revoked_at = datetime('now')
    WHERE id = ? AND tenant_id = ? AND role = 'business_staff'
      AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')
  `).bind(c.req.param('id'), user.tenant_id).run();
  if (!Number(result.meta?.changes || 0)) return c.json({ error: { code: 'NOT_FOUND', message: 'La invitación no existe, venció o ya fue utilizada.' } }, 404);
  return c.json({ success: true }, 200, { 'Cache-Control': 'no-store' });
});

// Invitaciones de equipo: rol, tenant y vencimiento quedan definidos en el servidor.
app.get('/api/manufacturer/users', async (c) => {
  const user = await manufacturerAdminIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede administrar los accesos del taller.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT u.id, u.name, u.email, m.role, m.created_at
    FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.tenant_id = ? AND m.role IN ('manufacturer_admin','manufacturer_staff','manufacturer_viewer')
    ORDER BY CASE m.role WHEN 'manufacturer_admin' THEN 0 WHEN 'manufacturer_staff' THEN 1 ELSE 2 END, m.created_at ASC
  `).bind(user.tenant_id).all<any>();
  return c.json((rows.results || []).map((row: any) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role === 'manufacturer_admin' ? 'owner' : row.role === 'manufacturer_staff' ? 'admin' : 'viewer',
    isBackupAdmin: false,
    addedAt: row.created_at,
  })), 200, { 'Cache-Control': 'no-store' });
});

app.post('/api/manufacturer/users/invitations', async (c) => {
  const user = await manufacturerAdminIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede invitar personas al taller.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const role = body?.role;
  const expiresInHours = Number(body?.expiresInHours);
  const allowedDurations = [0.25, 1, 24, 72, 168];
  if (!['manufacturer_staff', 'manufacturer_viewer'].includes(role) || !allowedDurations.includes(expiresInHours)) {
    return c.json({ error: { code: 'INVALID_INVITATION', message: 'Elegí un rol y un vencimiento válidos.' } }, 400);
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const inviteToken = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(inviteToken));
  const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const invitationId = crypto.randomUUID();
  await c.env.DB.prepare(`
    INSERT INTO tenant_invitations (id, tenant_id, created_by_user_id, role, token_hash, expires_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?))
  `).bind(invitationId, user.tenant_id, user.id, role, tokenHash, `+${expiresInHours * 60} minutes`).run();
  const baseUrl = (c.env.APP_BASE_URL || 'https://reviews.tabora.ar').replace(/\/$/, '');
  return c.json({
    success: true,
    inviteUrl: `${baseUrl}/invitacion/${inviteToken}`,
    expiresAt: new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString(),
    role,
  }, 201, { 'Cache-Control': 'no-store' });
});

app.get('/api/manufacturer/users/invitations', async (c) => {
  const user = await manufacturerAdminIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede consultar las invitaciones del taller.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT id, role, expires_at, created_at
    FROM tenant_invitations
    WHERE tenant_id = ? AND role IN ('manufacturer_staff','manufacturer_viewer') AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')
    ORDER BY created_at DESC
    LIMIT 50
  `).bind(user.tenant_id).all<any>();
  return c.json((rows.results || []).map((row: any) => ({
    id: row.id,
    role: row.role === 'manufacturer_staff' ? 'admin' : 'viewer',
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  })), 200, { 'Cache-Control': 'no-store' });
});

app.delete('/api/manufacturer/users/invitations/:id', async (c) => {
  const user = await manufacturerAdminIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede revocar invitaciones del taller.' } }, 403);
  const result = await c.env.DB.prepare(`
    UPDATE tenant_invitations SET revoked_at = datetime('now')
    WHERE id = ? AND tenant_id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')
  `).bind(c.req.param('id'), user.tenant_id).run();
  if (!Number(result.meta?.changes || 0)) return c.json({ error: { code: 'NOT_FOUND', message: 'La invitación no existe, venció o ya fue utilizada.' } }, 404);
  return c.json({ success: true }, 200, { 'Cache-Control': 'no-store' });
});

app.delete('/api/manufacturer/users/:id', async (c) => {
  const user = await manufacturerAdminIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede revocar accesos del taller.' } }, 403);
  const memberId = c.req.param('id');
  if (!memberId || memberId === user.id) return c.json({ error: { code: 'INVALID_MEMBER', message: 'No podés quitarte el acceso desde esta pantalla.' } }, 400);
  const result = await c.env.DB.prepare(`
    DELETE FROM memberships
    WHERE user_id = ? AND tenant_id = ? AND role IN ('manufacturer_staff','manufacturer_viewer')
  `).bind(memberId, user.tenant_id).run();
  if (!Number(result.meta?.changes || 0)) return c.json({ error: { code: 'NOT_FOUND', message: 'No encontramos ese integrante del taller.' } }, 404);
  return c.json({ success: true }, 200, { 'Cache-Control': 'no-store' });
});

// Los datos del fabricante siempre se derivan de la membership autenticada.
// Nunca se acepta manufacturerId del navegador como límite de seguridad.
app.get('/api/manufacturer/summary', async (c) => {
  const user = await manufacturerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo un fabricante autenticado puede consultar este panel.' } }, 403);
  const [businesses, stands, atRisk, scanTotals, dailyScans, topCartel] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(DISTINCT business_id) AS count FROM cartels WHERE manufacturer_id = ?").bind(user.tenant_id).first<any>(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM cartels WHERE manufacturer_id = ? AND status = 'active'").bind(user.tenant_id).first<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS count FROM (
        SELECT c.business_id
        FROM cartels c
        LEFT JOIN scans s ON s.cartel_id = c.id AND s.is_test = 0
        WHERE c.manufacturer_id = ? AND c.status = 'active'
        GROUP BY c.business_id
        HAVING MAX(s.created_at) IS NULL OR MAX(s.created_at) < datetime('now', '-14 days')
      )
    `).bind(user.tenant_id).first<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN s.channel = 'qr' THEN 1 ELSE 0 END) AS qr,
        SUM(CASE WHEN s.channel = 'nfc' THEN 1 ELSE 0 END) AS nfc
      FROM scans s JOIN cartels c ON c.id = s.cartel_id
      WHERE c.manufacturer_id = ? AND s.is_test = 0 AND s.created_at >= datetime('now', '-29 days')
    `).bind(user.tenant_id).first<any>(),
    c.env.DB.prepare(`
      WITH RECURSIVE days(day, n) AS (
        SELECT date('now', '-3 hours', '-29 days'), 0
        UNION ALL SELECT date(day, '+1 day'), n + 1 FROM days WHERE n < 29
      )
      SELECT days.day, COUNT(s.id) AS total
      FROM days
      LEFT JOIN cartels c ON c.manufacturer_id = ? AND c.status NOT IN ('trash','replaced')
      LEFT JOIN scans s ON s.cartel_id = c.id AND s.is_test = 0 AND date(s.created_at, '-3 hours') = days.day
      GROUP BY days.day ORDER BY days.day ASC
    `).bind(user.tenant_id).all<any>(),
    c.env.DB.prepare(`
      SELECT c.id, c.name, COUNT(s.id) AS scans
      FROM cartels c LEFT JOIN scans s ON s.cartel_id = c.id AND s.is_test = 0 AND s.created_at >= datetime('now', '-29 days')
      WHERE c.manufacturer_id = ?
      GROUP BY c.id ORDER BY scans DESC, c.created_at DESC LIMIT 1
    `).bind(user.tenant_id).first<any>(),
  ]);
  return c.json({
    businessesCount: Number(businesses?.count || 0),
    activeCartelesCount: Number(stands?.count || 0),
    atRiskCount: Number(atRisk?.count || 0),
    scans30d: Number(scanTotals?.total || 0),
    qrScans30d: Number(scanTotals?.qr || 0),
    nfcScans30d: Number(scanTotals?.nfc || 0),
    scansByDay: (dailyScans.results || []).map((row: any) => ({ day: row.day, scans: Number(row.total || 0) })),
    topCartel: topCartel ? { id: topCartel.id, name: topCartel.name, scans: Number(topCartel.scans || 0) } : null,
    // No existe todavía un ledger de suscripciones/cobros para calcular MRR.
    mrr: null,
  });
});



app.post('/api/manufacturer/business-invitations', async (c) => {
  const user = await manufacturerWriteIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el equipo del fabricante puede crear enlaces para nuevos comercios.' } }, 403);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const invitationId = crypto.randomUUID();
  const expiresInDays = 30;
  await c.env.DB.prepare(`
    INSERT INTO tenant_invitations (id, tenant_id, created_by_user_id, role, token_hash, expires_at)
    VALUES (?, ?, ?, 'business_owner', ?, datetime('now', '+30 days'))
  `).bind(invitationId, user.tenant_id, user.id, tokenHash).run();
  const baseUrl = (c.env.APP_BASE_URL || 'https://reviews.tabora.ar').replace(/\/$/, '');
  return c.json({
    success: true,
    invitationId,
    inviteUrl: `${baseUrl}/invitacion/${token}`,
    expiresAt: new Date(Date.now() + expiresInDays * 86400000).toISOString(),
    role: 'business_owner',
  }, 201, { 'Cache-Control': 'no-store' });
});


app.post('/api/manufacturer/business-invitations/:token/accept', async (c) => {
  const user = await businessOwnerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Ingresá con la cuenta titular de tu comercio para vincular el cartel.' } }, 403);
  const token = c.req.param('token') || '';
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return c.json({ error: { code: 'INVITATION_NOT_FOUND', message: 'El enlace no existe o venció.' } }, 404);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const invitation = await c.env.DB.prepare(`
    SELECT i.id, i.tenant_id AS manufacturer_id, i.expires_at, i.used_at, i.revoked_at,
           t.name AS manufacturer_name, t.status AS manufacturer_status, t.type AS manufacturer_type
    FROM tenant_invitations i JOIN tenants t ON t.id = i.tenant_id
    WHERE i.token_hash = ? AND i.role = 'business_owner'
  `).bind(tokenHash).first<any>();
  if (!invitation || invitation.used_at || invitation.revoked_at || invitation.manufacturer_status !== 'active' ||
      invitation.manufacturer_type !== 'manufacturer' || new Date(invitation.expires_at).getTime() <= Date.now()) {
    return c.json({ error: { code: 'INVITATION_NOT_FOUND', message: 'El enlace ya fue utilizado, venció o fue revocado.' } }, 404);
  }
  let shortCode = '';
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  for (let attempt = 0; attempt < 8; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    let candidate = '';
    for (const byte of bytes) { candidate += alphabet[byte % alphabet.length]; if (candidate.length === 7) break; }
    const collision = await c.env.DB.prepare('SELECT id FROM cartels WHERE short_code = ? UNION ALL SELECT id FROM business_staff WHERE short_code = ? LIMIT 1').bind(candidate, candidate).first();
    if (!collision) { shortCode = candidate; break; }
  }
  if (!shortCode) return c.json({ error: { code: 'CODE_GENERATION_FAILED', message: 'No pudimos preparar el nuevo cartel. Pedí otro enlace.' } }, 503);
  const business = await c.env.DB.prepare('SELECT review_url, manufacturer_id FROM tenants WHERE id = ? AND type = \'business\'').bind(user.tenant_id).first<any>();
  if (!business) return c.json({ error: { code: 'BUSINESS_NOT_FOUND', message: 'No encontramos el comercio asociado a esta cuenta.' } }, 404);
  const conflictingCartel = await c.env.DB.prepare(
    "SELECT 1 AS found FROM cartels WHERE business_id = ? AND manufacturer_id IS NOT NULL AND manufacturer_id != ? LIMIT 1"
  ).bind(user.tenant_id, invitation.manufacturer_id).first();
  if ((business.manufacturer_id && business.manufacturer_id !== invitation.manufacturer_id) || conflictingCartel) {
    return c.json({ error: { code: 'BUSINESS_ALREADY_LINKED', message: 'Este comercio ya está vinculado a otro fabricante. Contactá a soporte para cambiar la vinculación.' } }, 409);
  }
  const cartelId = crypto.randomUUID();
  const previousDestination = await c.env.DB.prepare("SELECT target_url FROM cartels WHERE business_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1").bind(user.tenant_id).first<any>();
  const destination = business.review_url || previousDestination?.target_url || 'https://www.google.com/maps';
  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE tenant_invitations SET used_at = datetime('now'), used_by_user_id = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')"
    ).bind(user.id, invitation.id),
    c.env.DB.prepare(`
      UPDATE tenants
      SET manufacturer_id = ?
      WHERE id = ? AND type = 'business'
        AND (manufacturer_id IS NULL OR manufacturer_id = ?)
        AND NOT EXISTS (
          SELECT 1 FROM cartels
          WHERE business_id = tenants.id
            AND manufacturer_id IS NOT NULL
            AND manufacturer_id != ?
        )
        AND EXISTS (
          SELECT 1 FROM tenant_invitations
          WHERE id = ? AND used_by_user_id = ? AND used_at IS NOT NULL
        )
    `).bind(invitation.manufacturer_id, user.tenant_id, invitation.manufacturer_id, invitation.manufacturer_id, invitation.id, user.id),
    c.env.DB.prepare(`
      INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id)
      SELECT ?, ?, ?, ?, ?, 'Cartel nuevo', '', ?, 'active', 1, 1, ?
      WHERE EXISTS (
        SELECT 1 FROM tenants
        WHERE id = ? AND manufacturer_id = ?
      )
      AND EXISTS (
        SELECT 1 FROM tenant_invitations
        WHERE id = ? AND used_by_user_id = ? AND used_at IS NOT NULL
      )
    `).bind(cartelId, user.tenant_id, user.tenant_id, invitation.manufacturer_id, shortCode, destination, cartelId, user.tenant_id, invitation.manufacturer_id, invitation.id, user.id),
  ]);
  const invitationConsumed = Number((results[0] as any)?.meta?.changes || 0) === 1;
  const manufacturerLinked = Number((results[1] as any)?.meta?.changes || 0) === 1;
  const cartelCreated = Number((results[2] as any)?.meta?.changes || 0) === 1;
  if (!invitationConsumed) {
    return c.json({ error: { code: 'INVITATION_USED', message: 'El enlace ya fue utilizado.' } }, 409);
  }
  if (!manufacturerLinked || !cartelCreated) {
    await c.env.DB.prepare(
      "UPDATE tenant_invitations SET used_at = NULL, used_by_user_id = NULL WHERE id = ? AND used_by_user_id = ? AND used_at IS NOT NULL"
    ).bind(invitation.id, user.id).run();
    return c.json({ error: { code: 'BUSINESS_ALREADY_LINKED', message: 'El comercio quedó vinculado a otro fabricante antes de aceptar esta invitación. No se aplicaron cambios.' } }, 409);
  }
  const row = await c.env.DB.prepare('SELECT * FROM cartels WHERE id = ?').bind(cartelId).first<any>();
  return c.json({ success: true, manufacturerName: invitation.manufacturer_name, cartel: mapCartel(row) }, 201, { 'Cache-Control': 'no-store' });
});

app.post('/api/manufacturer/businesses', async (c) => {
  const user = await manufacturerWriteIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo un fabricante autenticado puede dar de alta comercios.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const category = typeof body?.category === 'string' ? body.category.trim() : '';
  const reviewUrl = typeof body?.reviewUrl === 'string' ? body.reviewUrl.trim() : '';
  if (name.length < 2 || name.length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      phone.length < 8 || phone.length > 32 || category.length < 2 || category.length > 80 ||
      !isAllowedReviewDestination(reviewUrl)) {
    return c.json({ error: { code: 'INVALID_BUSINESS', message: 'Revisá nombre, email, teléfono, rubro y enlace HTTPS de Google Reseñas.' } }, 400);
  }
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').bind(email).first();
  if (existing) return c.json({ error: { code: 'EMAIL_ALREADY_REGISTERED', message: 'Ese correo ya tiene una cuenta. El comercio deberá vincularse desde su acceso existente.' } }, 409);

  const businessId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const cartelId = crypto.randomUUID();
  const slugBase = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'comercio';
  const slug = `${slugBase}-${businessId.slice(0, 8)}`;
  let shortCode = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = makeShortCode();
    const exists = await c.env.DB.prepare('SELECT id FROM cartels WHERE short_code = ? UNION ALL SELECT id FROM business_staff WHERE short_code = ? LIMIT 1').bind(candidate, candidate).first();
    if (!exists) { shortCode = candidate; break; }
  }
  if (!shortCode) return c.json({ error: { code: 'CODE_GENERATION_FAILED', message: 'No pudimos generar un enlace único. Intentá otra vez.' } }, 503);

  const inviteToken = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const tokenHashBytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(inviteToken));
  const tokenHash = [...new Uint8Array(tokenHashBytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const statements = [
    c.env.DB.prepare("INSERT INTO tenants (id, type, name, slug, contact_email, phone, status, manufacturer_id) VALUES (?, 'business', ?, ?, ?, ?, 'active', ?)")
      .bind(businessId, name, slug, email, phone, user.tenant_id),
    c.env.DB.prepare("INSERT INTO users (id, email, name, password_hash, status) VALUES (?, ?, ?, NULL, 'active')")
      .bind(userId, email, name),
    c.env.DB.prepare("INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, 'business_owner')")
      .bind(userId, businessId),
    c.env.DB.prepare("INSERT INTO magic_link_tokens (token_hash, user_id, email, expires_at) VALUES (?, ?, ?, datetime('now', '+15 minutes'))")
      .bind(tokenHash, userId, email),
    c.env.DB.prepare(`
      INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, 1, ?)
    `).bind(cartelId, businessId, businessId, user.tenant_id, shortCode, `Cartel inicial · ${name}`, category, reviewUrl, cartelId),
  ];
  await c.env.DB.batch(statements);
  const cartel = await c.env.DB.prepare('SELECT * FROM cartels WHERE id = ?').bind(cartelId).first<any>();
  return c.json({
    business: {
      id: businessId, type: 'business', name, slug, contactEmail: email, phone,
      status: 'active', isPaused: false, createdAt: new Date().toISOString(),
      manufacturerId: user.tenant_id,
    },
    cartel: mapCartel(cartel),
    shortCode,
    inviteToken,
  }, 201);
});


app.post('/api/manufacturer/businesses/:id/invite', async (c) => {
  const user = await manufacturerAdminIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para invitar a este comercio.' } }, 403);
  const business = await c.env.DB.prepare(`
    SELECT t.id, t.contact_email, u.id AS user_id
    FROM tenants t
    JOIN memberships m ON m.tenant_id = t.id AND m.role = 'business_owner'
    JOIN users u ON u.id = m.user_id
    WHERE t.id = ? AND t.type = 'business' AND t.manufacturer_id = ?
    ORDER BY m.created_at ASC LIMIT 1
  `).bind(c.req.param('id'), user.tenant_id).first<any>();
  if (!business) return c.json({ error: { code: 'NOT_FOUND', message: 'No encontramos un titular de ese comercio dentro de tu red.' } }, 404);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  await c.env.DB.prepare("INSERT INTO magic_link_tokens (token_hash, user_id, email, expires_at) VALUES (?, ?, ?, datetime('now', '+15 minutes'))")
    .bind(tokenHash, business.user_id, business.contact_email).run();
  return c.json({ success: true, inviteToken: token, expiresInSeconds: 900 });
});

app.get('/api/manufacturer/businesses', async (c) => {
  const user = await manufacturerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver los comercios de este fabricante.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT t.id, t.type, t.name, t.slug, t.contact_email, t.phone, t.status, t.created_at,
      COUNT(DISTINCT CASE WHEN c.status = 'active' THEN c.id END) AS carteles_count
    FROM tenants t
    JOIN cartels c ON c.business_id = t.id
    WHERE t.type = 'business' AND c.manufacturer_id = ?
    GROUP BY t.id ORDER BY t.created_at DESC
  `).bind(user.tenant_id).all<any>();
  return c.json((rows.results || []).map((row: any) => ({
    id: row.id, type: row.type, name: row.name, slug: row.slug,
    contactEmail: row.contact_email, phone: row.phone || '',
    status: row.status, isPaused: row.status !== 'active',
    createdAt: row.created_at, cartelesCount: Number(row.carteles_count || 0),
  })));
});

app.get('/api/manufacturer/stands', async (c) => {
  const user = await manufacturerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver los carteles de este fabricante.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT c.*, COUNT(s.id) AS scans_count, MAX(s.created_at) AS last_scanned_at
    FROM cartels c
    LEFT JOIN scans s ON s.cartel_id = c.id AND s.is_test = 0
    WHERE c.manufacturer_id = ? AND c.status NOT IN ('trash','replaced')
    GROUP BY c.id ORDER BY c.created_at DESC
  `).bind(user.tenant_id).all<any>();
  return c.json((rows.results || []).map(mapCartel));
});


app.patch('/api/manufacturer/businesses/:id', async (c) => {
  const user = await manufacturerWriteIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo un fabricante autenticado puede actualizar comercios de su red.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  if (!body || Object.keys(body).length !== 1 || !['active', 'paused'].includes(body.status)) {
    return c.json({ error: { code: 'INVALID_STATUS', message: 'El estado debe ser active o paused.' } }, 400);
  }
  const status = body.status === 'paused' ? 'suspended' : 'active';
  const result = await c.env.DB.prepare(`
    UPDATE tenants SET status = ?
    WHERE id = ? AND type = 'business' AND manufacturer_id = ? AND status != ?
  `).bind(status, c.req.param('id'), user.tenant_id, status).run();
  if (result.meta.changes !== 1) {
    const existing = await c.env.DB.prepare('SELECT id FROM tenants WHERE id = ? AND type = \'business\' AND manufacturer_id = ?')
      .bind(c.req.param('id'), user.tenant_id).first();
    if (!existing) return c.json({ error: { code: 'NOT_FOUND', message: 'No encontramos ese comercio dentro de tu red.' } }, 404);
  }
  const row = await c.env.DB.prepare('SELECT id, type, name, slug, contact_email, phone, status, created_at FROM tenants WHERE id = ?')
    .bind(c.req.param('id')).first<any>();
  return c.json({
    id: row.id, type: row.type, name: row.name, slug: row.slug,
    contactEmail: row.contact_email, phone: row.phone || '',
    status: row.status, isPaused: row.status !== 'active', createdAt: row.created_at,
  });
});

app.get('/api/manufacturer/businesses/at-risk', async (c) => {
  const user = await manufacturerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para consultar actividad de fabricantes.' } }, 403);
  const plan = await c.env.DB.prepare("SELECT plan FROM tenants WHERE id = ? AND type = 'manufacturer' AND status = 'active'").bind(user.tenant_id).first<{ plan: string | null }>();
  if (plan?.plan !== 'pro' && plan?.plan !== 'fabrica') return c.json([], 200, { 'Cache-Control': 'no-store' });
  const rows = await c.env.DB.prepare(`
    SELECT t.id, t.name, t.slug, t.contact_email, t.phone, t.status, t.created_at,
      COUNT(DISTINCT c.id) AS carteles_count,
      MAX(s.created_at) AS last_scan_at,
      CAST(julianday('now') - julianday(MAX(s.created_at)) AS INTEGER) AS days_without_scans
    FROM tenants t
    JOIN cartels c ON c.business_id = t.id AND c.manufacturer_id = ?
    LEFT JOIN scans s ON s.cartel_id = c.id AND s.is_test = 0
    WHERE t.type = 'business' AND c.status = 'active'
    GROUP BY t.id
    HAVING MAX(s.created_at) IS NULL OR MAX(s.created_at) < datetime('now', '-14 days')
    ORDER BY MAX(s.created_at) ASC
  `).bind(user.tenant_id).all<any>();
  const visibleRows = await Promise.all((rows.results || []).map(async (row: any) => {
    const key = `manufacturer-risk-dismissed:${user.tenant_id}:${row.id}`;
    const dismissedAt = await c.env.KV.get(key);
    const lastScanAt = row.last_scan_at ? Date.parse(row.last_scan_at.replace(' ', 'T') + (row.last_scan_at.includes('Z') ? '' : 'Z')) : 0;
    if (dismissedAt && lastScanAt <= Number(dismissedAt)) return null;
    return row;
  }));
  return c.json(visibleRows.filter(Boolean).map((row: any) => ({
    business: {
      id: row.id, type: 'business', name: row.name, slug: row.slug,
      contactEmail: row.contact_email, phone: row.phone || '',
      status: row.status, createdAt: row.created_at, isDemo: false,
    },
    daysWithoutScans: row.days_without_scans == null ? null : Number(row.days_without_scans),
    cartelesCount: Number(row.carteles_count || 0),
    phone: row.phone || '',
    suggestedMessage: row.phone
      ? `Hola! ¿Cómo están? Vimos que los carteles de ${row.name} no registran actividad reciente. Si necesitan ayuda para reubicarlos o probarlos, estamos para darles una mano.`
      : `Hola! Vimos que los carteles de ${row.name} no registran actividad reciente. Si necesitan ayuda para reubicarlos o probarlos, estamos para darles una mano.`,
  })), 200, { 'Cache-Control': 'no-store' });
});

app.post('/api/manufacturer/businesses/:businessId/dismiss-risk', async (c) => {
  const user = await manufacturerIdentity(c);
  if (!user || !['manufacturer_admin', 'manufacturer_staff'].includes(user.role)) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para descartar alertas.' } }, 403);
  }
  const plan = await c.env.DB.prepare("SELECT plan FROM tenants WHERE id = ? AND type = 'manufacturer' AND status = 'active'").bind(user.tenant_id).first<{ plan: string | null }>();
  if (plan?.plan !== 'pro' && plan?.plan !== 'fabrica') return c.json({ error: { code: 'PLAN_REQUIRED', message: 'Las alertas están disponibles en un plan pago de fabricante.' } }, 403);
  const businessId = c.req.param('businessId');
  const linked = await c.env.DB.prepare("SELECT 1 FROM cartels WHERE manufacturer_id = ? AND business_id = ? AND status = 'active' LIMIT 1").bind(user.tenant_id, businessId).first();
  if (!linked) return c.json({ error: { code: 'NOT_FOUND', message: 'No encontramos ese comercio en tu red.' } }, 404);
  await c.env.KV.put(`manufacturer-risk-dismissed:${user.tenant_id}:${businessId}`, String(Date.now()), { expirationTtl: 60 * 60 * 24 * 30 });
  return c.body(null, 204);
});

app.get('/api/business/stands', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para acceder a estos carteles.' } }, 403);
  const includeTrash = c.req.query('includeTrash') === 'true';
  const rows = await c.env.DB.prepare(
    `SELECT c.*, COUNT(s.id) AS scans_count, MAX(s.created_at) AS last_scanned_at
     FROM cartels c
     LEFT JOIN cartels related ON related.business_id = c.business_id
       AND COALESCE(related.lineage_id, related.id) = COALESCE(c.lineage_id, c.id)
     LEFT JOIN scans s ON s.cartel_id = related.id AND s.is_test = 0
     WHERE c.business_id = ? ${includeTrash ? '' : "AND c.status NOT IN ('trash','replaced')"}
     GROUP BY c.id ORDER BY c.created_at DESC`
  ).bind(user.tenant_id).all();
  return c.json((rows.results || []).map(mapCartel));
});

app.post('/api/business/stands', async (c) => {
  const user = await businessIdentity(c);
  if (!user || user.role !== 'business_owner') return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular del comercio puede crear carteles.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const location = typeof body?.locationDescription === 'string' ? body.locationDescription.trim() : '';
  const targetUrl = typeof body?.targetUrl === 'string' ? body.targetUrl.trim() : '';
  if (!name || name.length > 100 || location.length > 160 || !isAllowedReviewDestination(targetUrl)) {
    return c.json({ error: { code: 'INVALID_CARTEL', message: 'Completá el nombre y usá un enlace HTTPS válido de Google Reseñas.' } }, 400);
  }
  const business = await c.env.DB.prepare(
    "SELECT manufacturer_id, plan FROM tenants WHERE id = ? AND type = 'business' AND status = 'active'"
  ).bind(user.tenant_id).first<{ manufacturer_id: string | null; plan: string | null }>();
  if (!business) return c.json({ error: { code: 'BUSINESS_NOT_FOUND', message: 'No encontramos el comercio activo.' } }, 404);
  const cartelManufacturer = business.manufacturer_id ? null : await c.env.DB.prepare(
    "SELECT manufacturer_id FROM cartels WHERE business_id = ? AND manufacturer_id IS NOT NULL ORDER BY created_at ASC LIMIT 1"
  ).bind(user.tenant_id).first<{ manufacturer_id: string }>();
  if (business.manufacturer_id || cartelManufacturer?.manufacturer_id) {
    return c.json({ error: { code: 'MANUFACTURER_SUPPLIED_CARTELS', message: 'Los nuevos carteles de tu comercio se gestionan con el fabricante que te los proporciona.' } }, 403);
  }
  const ownCartelCount = await c.env.DB.prepare(
    "SELECT COUNT(*) AS total FROM cartels WHERE business_id = ? AND manufacturer_id IS NULL AND status != 'trash' AND replaced_cartel_id IS NULL AND created_at >= datetime('now', 'start of month')"
  ).bind(user.tenant_id).first<{ total: number }>();
  const businessPlan = business.plan || 'free';
  const monthlyPosterLimit = businessPlan === 'pro' ? 100 : 10;
  if (Number(ownCartelCount?.total || 0) >= monthlyPosterLimit) {
    return c.json({ error: { code: 'PLAN_LIMIT_REACHED', message: `Tu plan incluye ${monthlyPosterLimit} carteles nuevos por mes. Los reemplazos físicos no consumen cupo.` } }, 409);
  }
  const id = crypto.randomUUID();
  let shortCode = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = makeShortCode();
    const exists = await c.env.DB.prepare('SELECT id FROM cartels WHERE short_code = ? UNION ALL SELECT id FROM business_staff WHERE short_code = ? LIMIT 1').bind(candidate, candidate).first();
    if (!exists) { shortCode = candidate; break; }
  }
  if (!shortCode) return c.json({ error: { code: 'CODE_GENERATION_FAILED', message: 'No pudimos generar un enlace único. Intentá otra vez.' } }, 503);
  await c.env.DB.prepare(`
    INSERT INTO cartels (id, tenant_id, business_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
  `).bind(id, user.tenant_id, user.tenant_id, shortCode, name, location, targetUrl,
    body?.nfcEnabled === false ? 0 : 1, body?.qrEnabled === false ? 0 : 1, id).run();
  const row = await c.env.DB.prepare('SELECT * FROM cartels WHERE id = ?').bind(id).first();
  return c.json(mapCartel(row), 201);
});


app.post('/api/business/stands/:id/test-scan', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para probar este cartel.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const channel = body?.channel === 'nfc' ? 'nfc' : body?.channel === 'qr' ? 'qr' : null;
  if (!channel) return c.json({ error: { code: 'INVALID_CHANNEL', message: 'Canal de prueba no válido.' } }, 400);
  const cartel = await c.env.DB.prepare(
    "SELECT * FROM cartels WHERE (id = ? OR short_code = ?) AND business_id = ? AND status = 'active' LIMIT 1"
  ).bind(c.req.param('id'), c.req.param('id'), user.tenant_id).first<any>();
  if (!cartel || (channel === 'nfc' && !cartel.nfc_enabled) || (channel === 'qr' && !cartel.qr_enabled)) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Cartel o canal no disponible.' } }, 404);
  }
  await c.env.DB.prepare(
    "INSERT INTO scans (id, cartel_id, channel, created_at, is_test) VALUES (?, ?, ?, datetime('now'), 1)"
  ).bind(crypto.randomUUID(), cartel.id, channel).run();
  return c.json({ targetUrl: cartel.target_url, cartel: mapCartel(cartel), test: true });
});


app.post('/api/business/stands/:id/replace', async (c) => {
  const authenticated = await authenticateRequest(c.req.raw, c.env);
  const businessUser = authenticated?.tenant_type === 'business' && authenticated.role === 'business_owner' ? authenticated : null;
  const manufacturerUser = authenticated?.tenant_type === 'manufacturer' && ['manufacturer_admin','manufacturer_staff'].includes(authenticated.role) ? authenticated : null;
  const user = businessUser || manufacturerUser;
  const isManufacturer = Boolean(manufacturerUser);
  if (!user) {
    return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para reemplazar este cartel.' } }, 403);
  }
  const body = await c.req.json().catch(() => null) as any;
  const scopeColumn = isManufacturer ? 'manufacturer_id' : 'business_id';
  const old = await c.env.DB.prepare(
    `SELECT * FROM cartels WHERE (id = ? OR short_code = ?) AND ${scopeColumn} = ? AND status = 'active' LIMIT 1`
  ).bind(c.req.param('id'), c.req.param('id'), user.tenant_id).first<any>();
  if (!old) return c.json({ error: { code: 'NOT_FOUND', message: 'Cartel activo no encontrado en tu red.' } }, 404);
  const name = typeof body?.name === 'string' ? body.name.trim() : old.name;
  const location = typeof body?.locationDescription === 'string' ? body.locationDescription.trim() : (old.location_description || '');
  const targetUrl = typeof body?.targetUrl === 'string' ? body.targetUrl.trim() : old.target_url;
  const reasons = ['broken', 'lost', 'chip_failure', 'design_update'];
  const reason = reasons.includes(body?.reason) ? body.reason : 'design_update';
  if (!name || name.length > 100 || location.length > 160 || !isAllowedReviewDestination(targetUrl)) {
    return c.json({ error: { code: 'INVALID_REPLACEMENT', message: 'Revisá el nombre, la ubicación y el enlace de Google.' } }, 400);
  }
  // El QR físico conserva su URL: el código pasa del registro anterior al nuevo.
  const shortCode = old.short_code;
  const archivedShortCode = `old-${old.id.slice(0, 12)}`;
  const newId = crypto.randomUUID();
  const lineageId = old.lineage_id || old.id;
  const replacementResults = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE cartels SET short_code = ? WHERE id = ? AND ${scopeColumn} = ? AND status = 'active'`)
      .bind(archivedShortCode, old.id, user.tenant_id),
    c.env.DB.prepare(`INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id, replaced_cartel_id)
      SELECT ?, tenant_id, business_id, manufacturer_id, ?, ?, ?, ?, 'active', nfc_enabled, qr_enabled, ?, id
      FROM cartels WHERE id = ? AND ${scopeColumn} = ? AND status = 'active'`)
      .bind(newId, shortCode, name, location, targetUrl, lineageId, old.id, user.tenant_id),
    c.env.DB.prepare(`UPDATE cartels SET status = 'replaced', replaced_by_cartel_id = ?, replacement_reason = ?, lineage_id = ?, updated_at = datetime('now')
      WHERE id = ? AND ${scopeColumn} = ? AND status = 'active' AND EXISTS (SELECT 1 FROM cartels WHERE id = ?)`)
      .bind(newId, reason, lineageId, old.id, user.tenant_id, newId),
  ]);
  if (replacementResults[0]?.meta?.changes !== 1 || replacementResults[1]?.meta?.changes !== 1 || replacementResults[2]?.meta?.changes !== 1) {
    return c.json({ error: { code: 'REPLACEMENT_CONFLICT', message: 'El cartel ya fue reemplazado. Actualizá la lista e intentá nuevamente.' } }, 409);
  }
  const [oldUpdated, newCartel] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM cartels WHERE id = ?').bind(old.id).first<any>(),
    c.env.DB.prepare('SELECT * FROM cartels WHERE id = ?').bind(newId).first<any>(),
  ]);
  return c.json({ old: mapCartel(oldUpdated), new: mapCartel(newCartel) }, 201);
});

app.post('/api/business/stands/:id/test-link', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para probar este enlace.' } }, 403);
  const row = await c.env.DB.prepare(
    'SELECT short_code, target_url, status, nfc_enabled, qr_enabled FROM cartels WHERE (id = ? OR short_code = ?) AND business_id = ? LIMIT 1'
  ).bind(c.req.param('id'), c.req.param('id'), user.tenant_id).first<any>();
  if (!row) return c.json({ error: { code: 'NOT_FOUND', message: 'Cartel no encontrado.' } }, 404);
  const valid = row.status === 'active' && isAllowedReviewDestination(row.target_url) &&
    (Boolean(row.nfc_enabled) || Boolean(row.qr_enabled));
  return c.json({
    valid,
    httpStatus: valid ? 302 : 404,
    finalUrl: valid ? row.target_url : '',
  });
});

app.get('/api/business/stands/:id/qr', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para acceder a este cartel.' } }, 403);
  const row = await c.env.DB.prepare(
    'SELECT short_code, qr_enabled FROM cartels WHERE (id = ? OR short_code = ?) AND business_id = ? LIMIT 1'
  ).bind(c.req.param('id'), c.req.param('id'), user.tenant_id).first<{ short_code: string; qr_enabled: number }>();
  if (!row || !row.qr_enabled) return c.json({ error: { code: 'NOT_FOUND', message: 'Cartel o QR no disponible.' } }, 404);
  return c.json({ qrUrl: `https://r.tabora.ar/${row.short_code}?via=qr` });
});

app.get('/api/business/stands/:id', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para acceder a este cartel.' } }, 403);
  const row = await c.env.DB.prepare(
    `SELECT c.*, COUNT(s.id) AS scans_count, MAX(s.created_at) AS last_scanned_at
     FROM cartels c
     LEFT JOIN cartels related ON related.business_id = c.business_id
       AND COALESCE(related.lineage_id, related.id) = COALESCE(c.lineage_id, c.id)
     LEFT JOIN scans s ON s.cartel_id = related.id AND s.is_test = 0
     WHERE (c.id = ? OR c.short_code = ?) AND c.business_id = ?
     GROUP BY c.id LIMIT 1`
  ).bind(c.req.param('id'), c.req.param('id'), user.tenant_id).first();
  return row ? c.json(mapCartel(row)) : c.json({ error: { code: 'NOT_FOUND', message: 'Cartel no encontrado.' } }, 404);
});

app.patch('/api/business/stands/:id', async (c) => {
  const user = await businessIdentity(c);
  if (!user || user.role !== 'business_owner') return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular del comercio puede modificar carteles.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const row = await c.env.DB.prepare(
    'SELECT * FROM cartels WHERE (id = ? OR short_code = ?) AND business_id = ? LIMIT 1'
  ).bind(c.req.param('id'), c.req.param('id'), user.tenant_id).first<any>();
  if (!row) return c.json({ error: { code: 'NOT_FOUND', message: 'Cartel no encontrado.' } }, 404);
  if (row.status === 'replaced') {
    return c.json({ error: { code: 'CARTEL_REPLACED', message: 'Este cartel fue reemplazado y su enlace anterior ya no se puede reactivar.' } }, 409);
  }
  const updates: string[] = [];
  const values: unknown[] = [];
  if (typeof body?.name === 'string') {
    const value = body.name.trim();
    if (!value || value.length > 100) return c.json({ error: { code: 'INVALID_NAME', message: 'El nombre del cartel no es válido.' } }, 400);
    updates.push('name = ?'); values.push(value);
  }
  if (typeof body?.locationDescription === 'string') {
    const value = body.locationDescription.trim();
    if (value.length > 160) return c.json({ error: { code: 'INVALID_LOCATION', message: 'La ubicación es demasiado larga.' } }, 400);
    updates.push('location_description = ?'); values.push(value);
  }
  if (typeof body?.targetUrl === 'string') {
    const value = body.targetUrl.trim();
    if (!isAllowedReviewDestination(value)) return c.json({ error: { code: 'INVALID_URL', message: 'Solo se permiten enlaces HTTPS oficiales de Google.' } }, 400);
    updates.push('target_url = ?'); values.push(value);
  }
  if (typeof body?.nfcEnabled === 'boolean') { updates.push('nfc_enabled = ?'); values.push(body.nfcEnabled ? 1 : 0); }
  if (typeof body?.qrEnabled === 'boolean') { updates.push('qr_enabled = ?'); values.push(body.qrEnabled ? 1 : 0); }
  if (typeof body?.status === 'string') {
    const status = body.status === 'retirado' || body.status === 'trash' ? 'trash' :
      body.status === 'activo' || body.status === 'active' ? 'active' :
      body.status === 'inactive' ? 'inactive' : null;
    if (!status) return c.json({ error: { code: 'INVALID_STATUS', message: 'Estado de cartel no válido.' } }, 400);
    updates.push('status = ?'); values.push(status);
    if (status === 'trash') updates.push("deleted_at = datetime('now')");
    if (status === 'active') updates.push('deleted_at = NULL');
  }
  if (!updates.length) return c.json(mapCartel(row));
  updates.push("updated_at = datetime('now')");
  values.push(row.id, user.tenant_id);
  await c.env.DB.prepare(`UPDATE cartels SET ${updates.join(', ')} WHERE id = ? AND business_id = ?`).bind(...values).run();
  const updated = await c.env.DB.prepare('SELECT * FROM cartels WHERE id = ?').bind(row.id).first();
  return c.json(mapCartel(updated));
});


app.get('/api/business/stands/:id/detail', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver este cartel.' } }, 403);
  const row = await c.env.DB.prepare(
    'SELECT * FROM cartels WHERE (id = ? OR short_code = ?) AND business_id = ? LIMIT 1'
  ).bind(c.req.param('id'), c.req.param('id'), user.tenant_id).first<any>();
  if (!row) return c.json({ error: { code: 'NOT_FOUND', message: 'Cartel no encontrado.' } }, 404);
  const lineageId = row.lineage_id || row.id;
  const [all, month, peakHour, peakDay, recentScans] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) AS total FROM scans WHERE cartel_id IN (SELECT id FROM cartels WHERE business_id = ? AND COALESCE(lineage_id, id) = ?) AND is_test = 0").bind(user.tenant_id, lineageId).first<any>(),
    c.env.DB.prepare("SELECT COUNT(*) AS total, SUM(channel = 'nfc') AS nfc, SUM(channel = 'qr') AS qr FROM scans WHERE cartel_id IN (SELECT id FROM cartels WHERE business_id = ? AND COALESCE(lineage_id, id) = ?) AND is_test = 0 AND created_at >= datetime('now', 'start of month')").bind(user.tenant_id, lineageId).first<any>(),
    c.env.DB.prepare("SELECT strftime('%H', created_at, '-3 hours') AS hour, COUNT(*) AS total FROM scans WHERE cartel_id IN (SELECT id FROM cartels WHERE business_id = ? AND COALESCE(lineage_id, id) = ?) AND is_test = 0 GROUP BY hour ORDER BY total DESC LIMIT 1").bind(user.tenant_id, lineageId).first<any>(),
    c.env.DB.prepare("SELECT strftime('%w', created_at, '-3 hours') AS weekday, COUNT(*) AS total FROM scans WHERE cartel_id IN (SELECT id FROM cartels WHERE business_id = ? AND COALESCE(lineage_id, id) = ?) AND is_test = 0 GROUP BY weekday ORDER BY total DESC LIMIT 1").bind(user.tenant_id, lineageId).first<any>(),
    c.env.DB.prepare("SELECT id, channel, created_at FROM scans WHERE cartel_id IN (SELECT id FROM cartels WHERE business_id = ? AND COALESCE(lineage_id, id) = ?) AND is_test = 0 ORDER BY created_at DESC LIMIT 12").bind(user.tenant_id, lineageId).all<any>(),
  ]);
  const weekdays = ['Domingos', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábados'];
  const createdAt = row.created_at;
  return c.json({
    cartel: mapCartel(row),
    totalScans: Number(all?.total || 0),
    monthScans: Number(month?.total || 0),
    nfcScans: Number(month?.nfc || 0),
    qrScans: Number(month?.qr || 0),
    peakHour: peakHour?.hour ? `${peakHour.hour}:00 h` : 'Sin datos suficientes',
    peakDay: peakDay?.weekday !== undefined ? weekdays[Number(peakDay.weekday)] : 'Sin datos suficientes',
    privacyMessage: 'No registramos el dispositivo ni la ubicación del visitante. Guardamos el cartel, el canal y la fecha; si se usa un enlace asignado a un colaborador, también registramos ese código de equipo para atribuir la interacción al comercio.',
    timeline: [
      ...((recentScans.results || []).map((scan: any) => ({
        id: scan.id,
        cartelId: row.id,
        type: 'scan',
        title: 'Interacción registrada',
        description: scan.channel === 'nfc' ? 'Acceso mediante chip NFC' : scan.channel === 'qr' ? 'Acceso mediante código QR' : 'Acceso mediante enlace sin canal identificado',
        timestamp: scan.created_at,
      }))),
      {
        id: `created-${row.id}`,
        cartelId: row.id,
        type: 'created',
        title: 'Cartel creado',
        description: 'Enlace permanente de redirección asignado',
        timestamp: createdAt,
      },
    ],
  });
});


// Persisted business profile: the owner can edit the tenant name and the default
// Google Reviews destination. Changing the destination updates every active stand,
// while each QR/NFC short URL remains permanent.
app.patch('/api/business/profile/:id', async (c) => {
  const user = await businessOwnerIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede editar los datos del comercio.' } }, 403);
  if (c.req.param('id') !== user.tenant_id) {
    return c.json({ error: { code: 'TENANT_MISMATCH', message: 'No podés editar otro comercio desde esta sesión.' } }, 403);
  }
  const body = await c.req.json().catch(() => null) as any;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return c.json({ error: { code: 'INVALID_PROFILE', message: 'Los datos enviados no son válidos.' } }, 400);
  }
  const current = await c.env.DB.prepare(
    'SELECT id, type, name, slug, contact_email, phone, address, category, city, website, status, manufacturer_id, review_url, brand_color, brand_logo FROM tenants WHERE id = ? AND type = \'business\''
  ).bind(user.tenant_id).first<any>();
  if (!current) return c.json({ error: { code: 'NOT_FOUND', message: 'No encontramos el comercio.' } }, 404);

  const name = body.name === undefined ? current.name : (typeof body.name === 'string' ? body.name.trim() : '');
  const phone = body.phone === undefined ? (current.phone || '') : (typeof body.phone === 'string' ? body.phone.trim() : '');
  const address = body.address === undefined ? (current.address || '') : (typeof body.address === 'string' ? body.address.trim() : '');
  const category = body.category === undefined ? (current.category || '') : (typeof body.category === 'string' ? body.category.trim() : '');
  const city = body.city === undefined ? (current.city || '') : (typeof body.city === 'string' ? body.city.trim() : '');
  const website = body.website === undefined ? (current.website || '') : (typeof body.website === 'string' ? body.website.trim() : '');
  const reviewUrl = body.reviewUrl === undefined ? (current.review_url || '') : (typeof body.reviewUrl === 'string' ? body.reviewUrl.trim() : '');

  if (name.length < 2 || name.length > 120 || phone.length > 32 || (phone && phone.length < 8) ||
      address.length > 240 || category.length > 80 || city.length > 120 || website.length > 240) {
    return c.json({ error: { code: 'INVALID_PROFILE', message: 'Revisá el nombre, teléfono, dirección, rubro y ciudad. Hay campos demasiado largos o incompletos.' } }, 400);
  }
  if (website) {
    try {
      const parsedWebsite = new URL(website);
      if (parsedWebsite.protocol !== 'https:' || parsedWebsite.username || parsedWebsite.password) throw new Error('invalid website');
    } catch {
      return c.json({ error: { code: 'INVALID_WEBSITE', message: 'El sitio web debe ser una URL HTTPS válida.' } }, 400);
    }
  }
  if (reviewUrl && !isAllowedReviewDestination(reviewUrl)) {
    return c.json({ error: { code: 'INVALID_REVIEW_URL', message: 'Pegá un enlace HTTPS válido de Google Maps o Google Reseñas.' } }, 400);
  }

  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE tenants SET name = ?, phone = ?, address = ?, category = ?, city = ?, website = ?, review_url = ? WHERE id = ? AND type = \'business\'')
      .bind(name, phone || null, address || null, category || null, city || null, website || null, reviewUrl || null, user.tenant_id),
    ...(body.reviewUrl !== undefined && reviewUrl ? [c.env.DB.prepare("UPDATE cartels SET target_url = ?, updated_at = datetime('now') WHERE business_id = ? AND status = 'active'").bind(reviewUrl, user.tenant_id)] : []),
  ]);
  return c.json({
    id: current.id, type: 'business', name, slug: current.slug,
    contactEmail: current.contact_email, phone,
    address: address || undefined, category: category || undefined,
    city: city || undefined, website: website || undefined,
    manufacturerId: current.manufacturer_id || undefined,
    reviewUrl: reviewUrl || undefined, brandColor: current.brand_color || undefined,
    brandLogo: current.brand_logo || undefined, status: current.status,
  }, 200, { 'Cache-Control': 'no-store' });
});

// Manufacturer brand settings are tenant-scoped and persisted in D1.
app.patch('/api/manufacturer/brand', async (c) => {
  const user = await manufacturerAdminIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular del taller puede editar su identidad.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return c.json({ error: { code: 'INVALID_BRAND', message: 'Los datos de marca no son válidos.' } }, 400);
  }
  const current = await c.env.DB.prepare(
    'SELECT id, type, name, slug, contact_email, phone, status, manufacturer_id, review_url, brand_color, brand_logo FROM tenants WHERE id = ? AND type = \'manufacturer\''
  ).bind(user.tenant_id).first<any>();
  if (!current) return c.json({ error: { code: 'NOT_FOUND', message: 'No encontramos el taller.' } }, 404);
  const name = body.name === undefined ? current.name : (typeof body.name === 'string' ? body.name.trim() : '');
  const color = body.brandColor === undefined ? (current.brand_color || '#bec8ff') : body.brandColor;
  const logo = body.brandLogo === undefined ? (current.brand_logo || '') : body.brandLogo;
  if (name.length < 2 || name.length > 120 || typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color) ||
      typeof logo !== 'string' || logo.length > 300000 || (logo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(logo))) {
    return c.json({ error: { code: 'INVALID_BRAND', message: 'Revisá el nombre, el color y el archivo de imagen (PNG, JPG o WebP de hasta 200 KB).' } }, 400);
  }
  await c.env.DB.prepare('UPDATE tenants SET name = ?, brand_color = ?, brand_logo = ? WHERE id = ? AND type = \'manufacturer\'')
    .bind(name, color, logo || null, user.tenant_id).run();
  return c.json({
    id: current.id, type: 'manufacturer', name, slug: current.slug,
    contactEmail: current.contact_email, phone: current.phone || '',
    brandColor: color, brandLogo: logo || undefined, status: current.status,
  }, 200, { 'Cache-Control': 'no-store' });
});

app.get('/api/business/summary', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver estas métricas.' } }, 403);
  const range = c.req.query('range') === '30d' ? '-30 days' : '-7 days';
  const dayCount = range === '-30 days' ? 30 : 7;
  // Argentina usa UTC-3 todo el año: días y horas se cuentan en hora local, desde el primer día del gráfico.
  const since = `-${dayCount - 1} days`;
  const [totals, days, hours, top, recent, active] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) AS total, SUM(channel = 'nfc') AS nfc, SUM(channel = 'qr') AS qr FROM scans s JOIN cartels c ON c.id = s.cartel_id WHERE c.business_id = ? AND s.is_test = 0 AND date(s.created_at, '-3 hours') >= date('now', '-3 hours', ?)").bind(user.tenant_id, since).first<any>(),
    // Días en hora argentina (UTC-3, sin horario de verano), con los días sin escaneos en cero.
    c.env.DB.prepare(`
      WITH RECURSIVE days(day, n) AS (
        SELECT date('now', '-3 hours', ?), 1
        UNION ALL SELECT date(day, '+1 day'), n + 1 FROM days WHERE n < ?
      )
      SELECT days.day AS date,
             COALESCE(SUM(s.channel = 'nfc'), 0) AS nfc,
             COALESCE(SUM(s.channel = 'qr'), 0) AS qr,
             COUNT(s.id) AS total
      FROM days
      LEFT JOIN (
        SELECT s.id, s.channel, date(s.created_at, '-3 hours') AS local_day
        FROM scans s JOIN cartels c ON c.id = s.cartel_id
        WHERE c.business_id = ? AND s.is_test = 0
      ) s ON s.local_day = days.day
      GROUP BY days.day ORDER BY days.day
    `).bind(`-${dayCount - 1} days`, dayCount, user.tenant_id).all(),
    c.env.DB.prepare("SELECT CAST(strftime('%H', s.created_at, '-3 hours') AS INTEGER) AS hour, COUNT(*) AS count FROM scans s JOIN cartels c ON c.id = s.cartel_id WHERE c.business_id = ? AND s.is_test = 0 AND date(s.created_at, '-3 hours') >= date('now', '-3 hours', ?) GROUP BY hour ORDER BY hour").bind(user.tenant_id, since).all(),
    c.env.DB.prepare("SELECT c.id AS cartelId, c.name, COUNT(s.id) AS scans, COALESCE(SUM(s.channel = 'nfc'), 0) AS nfc, COALESCE(SUM(s.channel = 'qr'), 0) AS qr FROM cartels c LEFT JOIN cartels related ON related.business_id = c.business_id AND COALESCE(related.lineage_id, related.id) = COALESCE(c.lineage_id, c.id) LEFT JOIN scans s ON s.cartel_id = related.id AND s.is_test = 0 AND date(s.created_at, '-3 hours') >= date('now', '-3 hours', ?) WHERE c.business_id = ? AND c.status = 'active' GROUP BY c.id ORDER BY scans DESC LIMIT 10").bind(since, user.tenant_id).all(),
    c.env.DB.prepare("SELECT s.id, s.cartel_id AS cartelId, c.name AS cartelName, s.channel, strftime('%Y-%m-%dT%H:%M:%SZ', s.created_at) AS timestamp FROM scans s JOIN cartels c ON c.id = s.cartel_id WHERE c.business_id = ? AND s.is_test = 0 ORDER BY s.created_at DESC LIMIT 20").bind(user.tenant_id).all(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM cartels WHERE business_id = ? AND status = 'active'").bind(user.tenant_id).first<any>(),
  ]);
  const total = Number(totals?.total || 0);
  return c.json({
    totalScans: total,
    nfcScans: Number(totals?.nfc || 0),
    qrScans: Number(totals?.qr || 0),
    activeCartelesCount: Number(active?.count || 0),
    scansByDay: days.results || [],
    scansByHour: hours.results || [],
    topCarteles: top.results || [],
    recentScans: recent.results || [],
  });
});

async function collectPlatformHealth(env: any) {
  const checks = await Promise.all([
    (async () => {
      const started = Date.now();
      try {
        await env.DB.prepare('SELECT 1').first();
        return { name: 'Base de datos D1', category: 'database', status: 'operational', latencyMs: Date.now() - started, uptime90d: null, description: 'Consulta SELECT 1 ejecutada en esta comprobación. No representa disponibilidad histórica.' };
      } catch {
        return { name: 'Base de datos D1', category: 'database', status: 'outage', latencyMs: null, uptime90d: null, description: 'No se pudo ejecutar la consulta de comprobación.' };
      }
    })(),
    (async () => {
      const started = Date.now();
      try {
        await env.KV.get('__tabora_reviews_health_probe__');
        return { name: 'Almacenamiento KV', category: 'core', status: 'operational', latencyMs: Date.now() - started, uptime90d: null, description: 'Lectura de comprobación ejecutada. No se modificaron datos.' };
      } catch {
        return { name: 'Almacenamiento KV', category: 'core', status: 'outage', latencyMs: null, uptime90d: null, description: 'No se pudo ejecutar la lectura de comprobación.' };
      }
    })(),
  ]);
  return checks;
}

app.get('/api/admin/stats', async (c) => {
  const user = await platformIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo administración de plataforma puede consultar estas métricas.' } }, 403);
  const [tenantRows, cartelStats, scanStats, manufacturerRows, activeUserStats, businessCartelStats, manufacturerCartelStats] = await Promise.all([
    c.env.DB.prepare("SELECT type, COUNT(*) AS count FROM tenants WHERE status = 'active' GROUP BY type").all<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
      FROM cartels WHERE status != 'trash'
    `).first<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN s.channel = 'nfc' THEN 1 ELSE 0 END) AS nfc,
        SUM(CASE WHEN s.channel = 'qr' THEN 1 ELSE 0 END) AS qr
      FROM scans s JOIN cartels c ON c.id = s.cartel_id
      WHERE s.is_test = 0
    `).first<any>(),
    c.env.DB.prepare(`
      SELECT t.id, t.name, t.slug, t.contact_email, t.created_at,
        COUNT(DISTINCT c.business_id) AS businesses_count,
        COUNT(c.id) AS cartels_count
      FROM tenants t
      LEFT JOIN cartels c ON c.manufacturer_id = t.id AND c.status != 'trash'
      WHERE t.type = 'manufacturer' AND t.status = 'active'
      GROUP BY t.id ORDER BY t.created_at DESC
      LIMIT 200
    `).all<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(DISTINCT m.user_id) AS total
      FROM memberships m JOIN tenants t ON t.id = m.tenant_id
      WHERE t.status = 'active'
    `).first<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM cartels c JOIN tenants t ON t.id = c.business_id
      WHERE t.type = 'business' AND t.status = 'active' AND c.status != 'trash'
    `).first<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM cartels c JOIN tenants t ON t.id = c.manufacturer_id
      WHERE t.type = 'manufacturer' AND t.status = 'active' AND c.status != 'trash'
    `).first<any>(),
  ]);
  const counts = new Map((tenantRows.results || []).map((row: any) => [row.type, Number(row.count || 0)]));
  return c.json({
    totalScans: Number(scanStats?.total || 0),
    nfcScans: Number(scanStats?.nfc || 0),
    qrScans: Number(scanStats?.qr || 0),
    totalManufacturers: counts.get('manufacturer') || 0,
    totalBusinesses: counts.get('business') || 0,
    activeUsers: Number(activeUserStats?.total || 0),
    businessCarteles: Number(businessCartelStats?.total || 0),
    manufacturerCarteles: Number(manufacturerCartelStats?.total || 0),
    totalCarteles: Number(cartelStats?.total || 0),
    activeCarteles: Number(cartelStats?.active || 0),
    monthlyRevenueArs: null,
    annualizedRevenueArs: null,
    openIncidents: null,
    linkHealthPercentage: null,
    avgRedirectLatencyMs: null,
    uptimePercentage: null,
    manufacturers: (manufacturerRows.results || []).map((row: any) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      contactEmail: row.contact_email || '',
      businessesCount: Number(row.businesses_count || 0),
      cartelesCount: Number(row.carteles_count || 0),
      monthlyFeeArs: null,
      plan: null,
      health: 'unknown',
      createdAt: row.created_at,
    })),
    recentIncidents: [],
  }, 200, { 'Cache-Control': 'no-store' });
});

app.get('/api/admin/health', async (c) => {
  const user = await platformIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo administración de plataforma puede consultar la salud del sistema.' } }, 403);
  const checks = await collectPlatformHealth(c.env);
  const d1 = checks.find((item) => item.category === 'database')?.status === 'operational';
  const kv = checks.find((item) => item.name === 'Almacenamiento KV')?.status === 'operational';
  return c.json({ status: d1 && kv ? 'ok' : 'degraded', kv, d1, uptime: null }, 200, { 'Cache-Control': 'no-store' });
});

app.get('/api/admin/health/details', async (c) => {
  const user = await platformIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo administración de plataforma puede consultar la salud del sistema.' } }, 403);
  return c.json(await collectPlatformHealth(c.env), 200, { 'Cache-Control': 'no-store' });
});

app.post('/api/admin/health/diagnostic', async (c) => {
  const user = await platformIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo administración de plataforma puede ejecutar diagnósticos.' } }, 403);
  return c.json(await collectPlatformHealth(c.env), 200, { 'Cache-Control': 'no-store' });
});

app.get('/api/admin/tenants', async (c) => {
  const user = await platformIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo administración de plataforma puede ver los comercios.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT id, type, name, slug, contact_email, phone, status, created_at
    FROM tenants
    ORDER BY created_at DESC
    LIMIT 500
  `).all<any>();
  return c.json((rows.results || []).map((row: any) => ({
    id: row.id,
    type: row.type,
    name: row.name,
    slug: row.slug,
    contactEmail: row.contact_email,
    phone: row.phone || undefined,
    status: row.status,
    createdAt: row.created_at,
  })));
});

app.post('/api/admin/tenants/:id/suspend', async (c) => {
  const user = await platformIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo administración de plataforma puede suspender comercios.' } }, 403);
  const tenantId = c.req.param('id');
  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE tenants SET status = 'suspended' WHERE id = ? AND type != 'platform' AND status != 'suspended'"
    ).bind(tenantId),
    c.env.DB.prepare(
      "INSERT INTO platform_audit_logs (id, actor_user_id, action, target_tenant_id) SELECT ?, ?, 'tenant_suspended', ? WHERE changes() = 1"
    ).bind(crypto.randomUUID(), user.id, tenantId),
  ]);
  if (results[0].meta.changes !== 1) {
    return c.json({ error: { code: 'NOT_FOUND_OR_UNCHANGED', message: 'No se encontró un comercio suspendible o ya estaba suspendido.' } }, 404);
  }
  return c.json({ success: true });
});

app.post('/api/admin/tenants/:id/restore', async (c) => {
  const user = await platformIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'Solo administración de plataforma puede restaurar comercios.' } }, 403);
  const tenantId = c.req.param('id');
  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE tenants SET status = 'active' WHERE id = ? AND type != 'platform' AND status != 'active'"
    ).bind(tenantId),
    c.env.DB.prepare(
      "INSERT INTO platform_audit_logs (id, actor_user_id, action, target_tenant_id) SELECT ?, ?, 'tenant_restored', ? WHERE changes() = 1"
    ).bind(crypto.randomUUID(), user.id, tenantId),
  ]);
  if (results[0].meta.changes !== 1) {
    return c.json({ error: { code: 'NOT_FOUND_OR_UNCHANGED', message: 'No se encontró un comercio restaurable o ya estaba activo.' } }, 404);
  }
  return c.json({ success: true });
});

app.get('/api/business/staff', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver el equipo.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT s.id, s.tenant_id, s.name, s.role, s.short_code, s.active,
      COUNT(CASE WHEN sc.created_at >= datetime('now', 'start of month') AND sc.is_test = 0 THEN 1 END) AS scans_this_month
    FROM business_staff s LEFT JOIN scans sc ON sc.staff_id = s.id
    WHERE s.tenant_id = ? AND s.active = 1 GROUP BY s.id ORDER BY scans_this_month DESC, s.created_at ASC
  `).bind(user.tenant_id).all<any>();
  return c.json((rows.results || []).map((row: any, index: number) => ({
    id: row.id, businessId: row.tenant_id, name: row.name, role: row.role,
    shortCode: row.short_code, scansThisMonth: Number(row.scans_this_month || 0),
    rank: index + 1, active: Boolean(row.active),
  })));
});

app.post('/api/business/staff', async (c) => {
  const user = await businessIdentity(c);
  if (!user || user.role !== 'business_owner') return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede agregar colaboradores.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const role = typeof body?.role === 'string' ? body.role.trim() : 'Atención';
  if (!name || name.length > 80 || !role || role.length > 60) return c.json({ error: { code: 'INVALID_STAFF', message: 'Revisá el nombre y el puesto del colaborador.' } }, 400);
  let shortCode = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = makeShortCode();
    const [cartel, staff] = await Promise.all([
      c.env.DB.prepare('SELECT id FROM cartels WHERE short_code = ?').bind(candidate).first(),
      c.env.DB.prepare('SELECT id FROM business_staff WHERE short_code = ?').bind(candidate).first(),
    ]);
    if (!cartel && !staff) { shortCode = candidate; break; }
  }
  if (!shortCode) return c.json({ error: { code: 'CODE_GENERATION_FAILED', message: 'No pudimos generar un enlace único. Intentá otra vez.' } }, 503);
  const id = crypto.randomUUID();
  await c.env.DB.prepare('INSERT INTO business_staff (id, tenant_id, name, role, short_code) VALUES (?, ?, ?, ?, ?)')
    .bind(id, user.tenant_id, name, role, shortCode).run();
  return c.json({ id, businessId: user.tenant_id, name, role, shortCode, scansThisMonth: 0, rank: 1, active: true }, 201);
});

app.patch('/api/business/staff/:id', async (c) => {
  const user = await businessIdentity(c);
  if (!user || user.role !== 'business_owner') return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede editar colaboradores.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const current = await c.env.DB.prepare('SELECT id, name, role FROM business_staff WHERE id = ? AND tenant_id = ? AND active = 1')
    .bind(c.req.param('id'), user.tenant_id).first<any>();
  if (!current) return c.json({ error: { code: 'NOT_FOUND', message: 'Colaborador no encontrado o inactivo.' } }, 404);
  const name = body?.name === undefined ? current.name : (typeof body.name === 'string' ? body.name.trim() : '');
  const role = body?.role === undefined ? current.role : (typeof body.role === 'string' ? body.role.trim() : '');
  if (!name || name.length > 80 || !role || role.length > 60) return c.json({ error: { code: 'INVALID_STAFF', message: 'Revisá el nombre y el puesto del colaborador.' } }, 400);
  await c.env.DB.prepare("UPDATE business_staff SET name = ?, role = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ? AND active = 1")
    .bind(name, role, current.id, user.tenant_id).run();
  return c.json({ id: current.id, businessId: user.tenant_id, name, role });
});

app.delete('/api/business/staff/:id', async (c) => {
  const user = await businessIdentity(c);
  if (!user || user.role !== 'business_owner') return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede quitar colaboradores.' } }, 403);
  const result = await c.env.DB.prepare("UPDATE business_staff SET active = 0, updated_at = datetime('now') WHERE id = ? AND tenant_id = ? AND active = 1")
    .bind(c.req.param('id'), user.tenant_id).run();
  if (result.meta.changes !== 1) return c.json({ error: { code: 'NOT_FOUND', message: 'Colaborador no encontrado o ya inactivo.' } }, 404);
  return c.json({ success: true });
});

app.get('/api/business/reports', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver estos reportes.' } }, 403);
  const rows = await c.env.DB.prepare(`
    SELECT strftime('%Y-%m', s.created_at) AS month,
           COUNT(*) AS total_scans,
           SUM(s.channel = 'nfc') AS nfc_scans,
           SUM(s.channel = 'qr') AS qr_scans
    FROM scans s
    JOIN cartels c ON c.id = s.cartel_id
    WHERE c.business_id = ? AND s.is_test = 0
    GROUP BY strftime('%Y-%m', s.created_at)
    ORDER BY month DESC
    LIMIT 24
  `).bind(user.tenant_id).all<any>();
  const reports = [];
  for (const row of rows.results || []) {
    const top = await c.env.DB.prepare(`
      SELECT c.id AS cartel_id, COUNT(s.id) AS scans
      FROM scans s JOIN cartels c ON c.id = s.cartel_id
      WHERE c.business_id = ? AND s.is_test = 0
        AND strftime('%Y-%m', s.created_at) = ?
      GROUP BY c.id ORDER BY scans DESC LIMIT 1
    `).bind(user.tenant_id, row.month).first<any>();
    reports.push({
      id: row.month,
      businessId: user.tenant_id,
      month: row.month,
      totalScans: Number(row.total_scans || 0),
      nfcScans: Number(row.nfc_scans || 0),
      qrScans: Number(row.qr_scans || 0),
      ...(top?.cartel_id ? { topCartelId: top.cartel_id } : {}),
    });
  }
  return c.json(reports);
});

app.get('/api/business/reports/weekly-preview', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver este resumen.' } }, 403);
  const [current, previous, top, quiet] = await Promise.all([
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total, SUM(channel = 'nfc') AS nfc, SUM(channel = 'qr') AS qr
      FROM scans s JOIN cartels c ON c.id = s.cartel_id
      WHERE c.business_id = ? AND s.is_test = 0 AND s.created_at >= datetime('now', '-7 days')
    `).bind(user.tenant_id).first<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM scans s JOIN cartels c ON c.id = s.cartel_id
      WHERE c.business_id = ? AND s.is_test = 0
        AND s.created_at >= datetime('now', '-14 days')
        AND s.created_at < datetime('now', '-7 days')
    `).bind(user.tenant_id).first<any>(),
    c.env.DB.prepare(`
      SELECT c.name, COUNT(s.id) AS scans
      FROM scans s JOIN cartels c ON c.id = s.cartel_id
      WHERE c.business_id = ? AND s.is_test = 0 AND s.created_at >= datetime('now', '-7 days')
      GROUP BY c.id ORDER BY scans DESC LIMIT 1
    `).bind(user.tenant_id).first<any>(),
    c.env.DB.prepare(`
      SELECT c.name, COUNT(s.id) AS scans
      FROM cartels c LEFT JOIN scans s ON s.cartel_id = c.id
        AND s.is_test = 0 AND s.created_at >= datetime('now', '-7 days')
      WHERE c.business_id = ? AND c.status = 'active'
      GROUP BY c.id ORDER BY scans ASC LIMIT 1
    `).bind(user.tenant_id).first<any>(),
  ]);
  const total = Number(current?.total || 0);
  const prior = Number(previous?.total || 0);
  const delta = prior === 0 ? null : Math.round(((total - prior) / prior) * 100);
  const now = new Date();
  const start = new Date(now.getTime() - 7 * 86400000);
  const format = (date: Date) => date.toLocaleDateString('es-AR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
  const comparison = delta === null ? (prior === 0 ? 'Todavía no hay una semana anterior con actividad para comparar.' : '') : `${delta >= 0 ? '+' : ''}${delta}% frente a la semana anterior.`;
  const line1 = `En los últimos 7 días se registraron ${total} interacciones reales (${Number(current?.qr || 0)} QR y ${Number(current?.nfc || 0)} NFC).${comparison ? ' ' + comparison : ''}`;
  const line2 = top ? `El cartel "${top.name}" fue el más activo con ${Number(top.scans)} interacciones.` : 'Todavía no hay interacciones reales registradas en este período.';
  const line3 = 'Las reseñas de Google no están conectadas: no calculamos ni inventamos reseñas potenciales.';
  const suggestedAction = quiet && Number(quiet.scans) === 0
    ? `El cartel "${quiet.name}" no registró interacciones esta semana. Revisá su ubicación y que el QR/NFC esté visible.`
    : quiet
      ? `El cartel "${quiet.name}" fue el de menor actividad esta semana (${Number(quiet.scans)} interacciones). Revisá si está bien ubicado.`
      : 'Activá tus carteles en los puntos donde tus clientes puedan verlos fácilmente.';
  return c.json({
    period: `${format(start)} - ${format(now)}`,
    line1,
    line2,
    line3,
    suggestedAction,
  });
});

app.get('/api/business/reports/settings', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver esta configuración.' } }, 403);
  const row = await c.env.DB.prepare(
    'SELECT delivery_day, delivery_hour, channel, email_recipient, whatsapp_phone FROM business_report_settings WHERE tenant_id = ?'
  ).bind(user.tenant_id).first<any>();
  return c.json({
    deliveryDay: row?.delivery_day || 'monday',
    deliveryHour: row?.delivery_hour || '09:00',
    channel: row?.channel || 'email',
    emailRecipient: row?.email_recipient || user.email,
    whatsappPhone: row?.whatsapp_phone || '',
  });
});

app.patch('/api/business/reports/settings', async (c) => {
  const user = await businessIdentity(c);
  if (!user || user.role !== 'business_owner') {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Solo el titular puede cambiar la configuración de reportes.' } }, 403);
  }
  const body = await c.req.json().catch(() => null) as any;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return c.json({ error: { code: 'INVALID_REPORT_SETTINGS', message: 'La configuración enviada no es válida.' } }, 400);
  }
  const existing = await c.env.DB.prepare(
    'SELECT delivery_day, delivery_hour, channel, email_recipient, whatsapp_phone FROM business_report_settings WHERE tenant_id = ?'
  ).bind(user.tenant_id).first<any>();
  const day = body.deliveryDay ?? existing?.delivery_day ?? 'monday';
  const hour = body.deliveryHour ?? existing?.delivery_hour ?? '09:00';
  const channel = body.channel ?? existing?.channel ?? 'email';
  const emailValue = body.emailRecipient ?? existing?.email_recipient ?? user.email;
  const phoneValue = body.whatsappPhone ?? existing?.whatsapp_phone ?? '';
  const email = typeof emailValue === 'string' ? emailValue.trim() : '';
  const phone = typeof phoneValue === 'string' ? phoneValue.trim() : '';
  if (!['monday', 'friday', 'sunday'].includes(day) ||
      typeof hour !== 'string' || !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(hour) ||
      !['email', 'whatsapp', 'both'].includes(channel) ||
      (['email', 'both'].includes(channel) &&
        (!email.includes('@') || email.lastIndexOf('@') !== email.indexOf('@') ||
         !email.slice(email.indexOf('@') + 1).includes('.') || email.split('').some((character) => character.charCodeAt(0) <= 32))) ||
      (['whatsapp', 'both'].includes(channel) &&
        (!phone.startsWith('+') || !/^[1-9][0-9]{7,14}$/.test(phone.slice(1))))) {
    return c.json({ error: { code: 'INVALID_REPORT_SETTINGS', message: 'Revisá el día, horario y los datos del canal elegido. WhatsApp debe incluir código de país.' } }, 400);
  }
  await c.env.DB.prepare(`
    INSERT INTO business_report_settings (tenant_id, delivery_day, delivery_hour, channel, email_recipient, whatsapp_phone, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(tenant_id) DO UPDATE SET
      delivery_day = excluded.delivery_day,
      delivery_hour = excluded.delivery_hour,
      channel = excluded.channel,
      email_recipient = excluded.email_recipient,
      whatsapp_phone = excluded.whatsapp_phone,
      updated_at = datetime('now')
  `).bind(user.tenant_id, day, hour, channel, email, phone).run();
  return c.json({
    deliveryDay: day,
    deliveryHour: hour,
    channel,
    emailRecipient: email,
    whatsappPhone: phone,
  });
});

app.get('/api/business/alerts', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para ver estas alertas.' } }, 403);
  const rows = await c.env.DB.prepare(
    'SELECT id, tenant_id, type, title, message, severity, read_at, created_at FROM business_alerts WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100'
  ).bind(user.tenant_id).all<any>();
  return c.json((rows.results || []).map((row: any) => ({
    id: row.id,
    tenantId: row.tenant_id,
    type: row.type,
    title: row.title,
    message: row.message,
    severity: row.severity,
    read: Boolean(row.read_at),
    createdAt: row.created_at,
  })));
});

app.patch('/api/business/alerts', async (c) => {
  const user = await businessIdentity(c);
  if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'No tenés permisos para actualizar estas alertas.' } }, 403);
  const body = await c.req.json().catch(() => null) as any;
  const alertId = typeof body?.alertId === 'string' ? body.alertId.trim() : '';
  if (!alertId || body?.read !== true) {
    return c.json({ error: { code: 'INVALID_ALERT_UPDATE', message: 'La actualización de alerta no es válida.' } }, 400);
  }
  const result = await c.env.DB.prepare(
    "UPDATE business_alerts SET read_at = COALESCE(read_at, datetime('now')) WHERE id = ? AND tenant_id = ?"
  ).bind(alertId, user.tenant_id).run();
  if (result.meta.changes !== 1) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Alerta no encontrada.' } }, 404);
  }
  return c.body(null, 204);
});

async function serveAppAssets(c: any): Promise<Response> {
  const response = await c.env.ASSETS.fetch(c.req.raw);
  const headers = new Headers(response.headers);
  headers.set('Referrer-Policy', 'no-referrer');
  const url = new URL(c.req.url);
  if (url.pathname === '/login' && url.searchParams.has('token')) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

app.get('/r/:shortCode', (c) => redirectCartel(c, c.req.param('shortCode')));

// El dominio r.tabora.ar usa el código directamente en la raíz: r.tabora.ar/abc123.
app.get('/:shortCode', (c) => {
  if (new URL(c.req.url).hostname !== 'r.tabora.ar') return serveAppAssets(c);
  return redirectCartel(c, c.req.param('shortCode'));
});

app.all('/api/*', (c) => c.json({
  error: {
    code: 'API_NOT_READY',
    message: 'Este módulo todavía no está habilitado. No se guardaron cambios.',
  },
}, 503));

app.all('*', (c) => serveAppAssets(c));

async function purgeExpiredTrash(env: Env): Promise<void> {
  const expiredLineages = `
    SELECT COALESCE(t.lineage_id, t.id)
    FROM cartels t
    WHERE t.status = 'trash'
      AND t.deleted_at IS NOT NULL
      AND t.deleted_at <= datetime('now', '-30 days')
      AND NOT EXISTS (
        SELECT 1 FROM cartels member
        WHERE COALESCE(member.lineage_id, member.id) = COALESCE(t.lineage_id, t.id)
          AND (
            member.status NOT IN ('trash', 'replaced')
            OR (
              member.status = 'trash'
              AND (
                member.deleted_at IS NULL
                OR member.deleted_at > datetime('now', '-30 days')
              )
            )
          )
      )
  `;
  await env.DB.batch([
    env.DB.prepare(`
      INSERT OR IGNORE INTO business_alerts
        (id, tenant_id, type, title, message, severity, dedupe_key, created_at)
      SELECT lower(hex(randomblob(16))), c.business_id, 'inactivity',
        'Un cartel lleva 14 días sin actividad',
        'El cartel "' || c.name || '" no registra interacciones reales desde hace al menos 14 días.',
        'warning',
        'inactivity:' || COALESCE(c.lineage_id, c.id) || ':' || strftime('%Y-%m', 'now'),
        datetime('now')
      FROM cartels c
      WHERE c.status = 'active'
        AND EXISTS (
          SELECT 1 FROM scans s
          JOIN cartels related ON related.id = s.cartel_id
          WHERE related.business_id = c.business_id
            AND COALESCE(related.lineage_id, related.id) = COALESCE(c.lineage_id, c.id)
            AND s.is_test = 0
        )
        AND (
          SELECT MAX(s.created_at)
          FROM scans s
          JOIN cartels related ON related.id = s.cartel_id
          WHERE related.business_id = c.business_id
            AND COALESCE(related.lineage_id, related.id) = COALESCE(c.lineage_id, c.id)
            AND s.is_test = 0
        ) <= datetime('now', '-14 days')
    `),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')"),
    env.DB.prepare("DELETE FROM magic_link_tokens WHERE expires_at <= datetime('now') OR used_at IS NOT NULL"),
    env.DB.prepare("DELETE FROM auth_rate_limits WHERE window_start < datetime('now', '-1 day')"),
    env.DB.prepare(`DELETE FROM scans WHERE cartel_id IN (
      SELECT id FROM cartels WHERE COALESCE(lineage_id, id) IN (${expiredLineages})
    )`),
    env.DB.prepare(`DELETE FROM cartels WHERE COALESCE(lineage_id, id) IN (${expiredLineages})`),
  ]);
}

export default {
  fetch: app.fetch,
  scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(purgeExpiredTrash(env).catch(() => securityAlertOnce(
      env,
      `security:trash-cleanup:${new Date().toISOString().slice(0, 13)}`,
      'Falló la limpieza programada de carteles',
      `La tarea diaria de retención de carteles falló. Momento: ${new Date().toISOString()}. No se incluyeron datos de usuarios.`,
    )));
  },
};
