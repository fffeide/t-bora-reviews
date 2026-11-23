import type { Hono } from 'hono';
import { sendSecurityAlert, sendTransactionalEmail } from './email';

export interface AuthBindings {
  DB: D1Database;
  KV: KVNamespace;
  APP_BASE_URL?: string;
  MAIL_FROM_REVIEWS?: string;
  MAIL_FROM_SECURITY?: string;
  RESEND_API_KEY?: string;
  AUTH_CODE_PEPPER?: string;
  COOKIE_INSECURE?: string;
}

export interface AuthUserRow {
  id: string;
  email: string;
  name: string;
  email_verified_at: string | null;
  status: string;
  has_seen_onboarding?: number | boolean;
  tenant_id: string;
  role: string;
  tenant_name: string;
  tenant_type: string;
  tenant_slug: string;
  contact_email: string;
  phone?: string | null;
  address?: string | null;
  category?: string | null;
  city?: string | null;
  website?: string | null;
  review_url?: string | null;
  brand_color?: string | null;
  brand_logo?: string | null;
  manufacturer_id?: string | null;
  manufacturer_name?: string | null;
  tenant_status: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const PLATFORM_ADMIN_SESSION_SECONDS = 60 * 60 * 4;
const MAGIC_SECONDS = 60 * 15;
const EMAIL_CODE_SECONDS = 60 * 10;
// Correlation IDs are held only in memory and never persisted with user data.
const requestIds = new WeakMap<Request, string>();
export function setAuthRequestId(request: Request, requestId: string): void {
  requestIds.set(request, requestId);
}
export function getAuthRequestId(request: Request): string | undefined {
  return requestIds.get(request);
}

function logAuthStageFailure(c: any, stage: string, error: unknown): void {
  const rawName = error instanceof Error ? error.name : 'UnknownError';
  const errorName = /^[A-Za-z0-9_-]{1,64}$/.test(rawName) ? rawName : 'UnknownError';
  console.error(JSON.stringify({
    event: 'auth_operation_failed',
    requestId: getAuthRequestId(c.req.raw) || 'unavailable',
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    stage,
    errorName,
    timestamp: new Date().toISOString(),
  }));
}

function jsonError(c: any, status: number, code: string, message: string) {
  return c.json({ error: { code, message } }, status);
}

function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function cookieValue(request: Request, name: string): string | null {
  const cookie = request.headers.get('Cookie') || '';
  const part = cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith(name + '='));
  return part ? part.slice(name.length + 1) : null;
}

function sessionCookie(value: string, maxAge: number, insecureLocal = false): string {
  const domain = insecureLocal ? '' : 'Domain=.tabora.ar; ';
  const secure = insecureLocal ? '' : 'Secure; ';
  return `tabora_session=${encodeURIComponent(value)}; ${domain}Path=/; Max-Age=${maxAge}; HttpOnly; ${secure}SameSite=Lax`;
}

export function clearedSessionCookie(env: AuthBindings): string {
  return sessionCookie('', 0, env.COOKIE_INSECURE === '1');
}

async function rateAllowed(env: AuthBindings, email: string, action: string): Promise<boolean> {
  // Atomic D1 counter keyed by a one-way hash; no raw email or IP is persisted.
  const keyHash = await sha256(`${action}:${email}`);
  const result = await (env.DB.prepare(`
    INSERT INTO auth_rate_limits (key_hash, action, window_start, attempts)
    VALUES (?, ?, datetime('now'), 1)
    ON CONFLICT(key_hash) DO UPDATE SET
      attempts = CASE
        WHEN auth_rate_limits.window_start <= datetime('now', '-15 minutes') THEN 1
        ELSE auth_rate_limits.attempts + 1
      END,
      window_start = CASE
        WHEN auth_rate_limits.window_start <= datetime('now', '-15 minutes') THEN datetime('now')
        ELSE auth_rate_limits.window_start
      END
    RETURNING attempts
  `).bind(keyHash, action).first() as Promise<{ attempts: number } | null>);

  if ((result?.attempts || 0) > 5) {
    const alertKey = `security:auth-alert:${keyHash}`;
    const alreadyAlerted = await env.KV.get(alertKey);
    if (!alreadyAlerted) {
      const alert = await sendSecurityAlert(
        env,
        'Se superó el límite de intentos de autenticación',
        `Se superó el límite de intentos en el flujo "${action}". Momento: ${new Date().toISOString()}. No se almacenaron direcciones IP, correos en texto claro ni credenciales.`,
      );
      await env.KV.put(alertKey, alert.ok ? 'sent' : 'delivery-failed', {
        expirationTtl: alert.ok ? 3600 : 300,
      });
    }
    return false;
  }
  return true;
}

async function createMagicToken(env: AuthBindings, userId: string, email: string): Promise<string> {
  const token = randomToken();
  await env.DB.prepare(
    "INSERT INTO magic_link_tokens (token_hash, user_id, email, expires_at) VALUES (?, ?, ?, datetime('now', ?))",
  ).bind(await sha256(token), userId, email, `+${MAGIC_SECONDS} seconds`).run();
  return token;
}

async function emailCodeHash(env: AuthBindings, challengeId: string, code: string): Promise<string> {
  // A keyed digest prevents a database-only leak from exposing six-digit codes to offline brute force.
  const pepper = env.AUTH_CODE_PEPPER || env.RESEND_API_KEY;
  if (!pepper) throw new Error('EMAIL_CODE_SECRET_UNAVAILABLE');
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`tabora-reviews:email-code:${challengeId}:${code}`));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function escapeEmailHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  };
  return value.replace(/[&<>"']/g, (char) => entities[char] || char);
}

function generateEmailCode(): string {
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(value).padStart(6, '0');
}

async function sendEmailCode(
  env: AuthBindings,
  userId: string,
  email: string,
  purpose: 'verify' | 'login' | 'invite',
  name?: string,
  invitationId?: string,
  invitationBusinessName?: string,
): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM_REVIEWS) {
    console.error(JSON.stringify({ event: 'auth_email_delivery_failed', reason: 'MAIL_NOT_CONFIGURED' }));
    return false;
  }
  const challengeId = crypto.randomUUID();
  const code = generateEmailCode();
  const codeHash = await emailCodeHash(env, challengeId, code);
  await env.DB.prepare(
    "INSERT INTO email_otp_challenges (id, user_id, email, code_hash, purpose, expires_at, invitation_id, invitation_business_name) VALUES (?, ?, ?, ?, ?, datetime('now', ?), ?, ?)",
  ).bind(challengeId, userId, email, codeHash, purpose, `+${EMAIL_CODE_SECONDS} seconds`, invitationId || null, invitationBusinessName || null).run();
  const greeting = name ? `Hola ${name}. ` : '';
  const safeGreeting = name ? `Hola ${escapeEmailHtml(name)}.` : 'Hola.';
  const purposeLabel = purpose === 'verify' ? 'Activá tu cuenta' : purpose === 'invite' ? 'Aceptá tu invitación' : 'Ingresá a tu cuenta';
  const mail = await sendTransactionalEmail(env, 'reviews', {
    to: email,
    subject: purpose === 'verify' ? 'Tu código para activar Tábora Reviews' : purpose === 'invite' ? 'Tu código para aceptar una invitación a Tábora Reviews' : 'Tu código para ingresar a Tábora Reviews',
    text: `${greeting}Tu código de verificación es: ${code}\n\nVence en 10 minutos y se puede usar una sola vez. Si no lo solicitaste, ignorá este mensaje.`,
    html: `<!doctype html><html lang="es"><body style="margin:0;padding:28px 12px;background:#ffffff;color:#201f1c;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;border-collapse:separate;border-spacing:0;background:#ffffff;border:1px solid #e6e1d8;border-radius:20px;overflow:hidden"><tr><td style="padding:24px 28px 18px;border-bottom:1px solid #e6e1d8"><div style="font-family:Georgia,serif;font-size:26px;letter-spacing:-1px;color:#201f1c">tábora <span style="font-size:14px;font-style:italic;color:#746b5e">reviews</span></div><div style="margin-top:8px;color:#ffbf1f;font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase">ACCESO SEGURO</div></td></tr><tr><td style="padding:28px"><p style="margin:0 0 8px;color:#746b5e;font-size:13px">${safeGreeting}</p><h1 style="margin:0 0 12px;color:#201f1c;font-family:Georgia,serif;font-size:30px;font-weight:400;line-height:1.1">${purposeLabel}</h1><p style="margin:0 0 22px;color:#746b5e;font-size:14px;line-height:1.6">Ingresá este código de seis dígitos para continuar:</p><div style="padding:20px 12px;background:#f5f3ee;border:1px solid #e6e1d8;border-radius:14px;text-align:center;color:#8b6500;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:9px">${code}</div><p style="margin:18px 0 0;color:#746b5e;font-size:12px;line-height:1.6">Vence en 10 minutos y se puede usar una sola vez. Si no solicitaste este código, ignorá el mensaje.</p></td></tr><tr><td style="padding:16px 28px;border-top:1px solid #e6e1d8;color:#8a8173;font-size:11px;line-height:1.5">Tábora Reviews · Hecho en Argentina<br>Este correo es automático; no respondas a este mensaje.</td></tr></table></body></html>`,
  });
  if (!mail.ok) {
    console.error(JSON.stringify({ event: 'auth_email_delivery_failed', reason: 'code' in mail ? mail.code : 'RESEND_REJECTED' }));
    await env.DB.prepare('DELETE FROM email_otp_challenges WHERE id = ?').bind(challengeId).run();
    return false;
  }
  return true;
}

export async function authenticateRequest(request: Request, env: AuthBindings): Promise<AuthUserRow | null> {
  const raw = cookieValue(request, 'tabora_session');
  if (!raw) return null;
  const hash = await sha256(raw);
  return env.DB.prepare(`
    SELECT u.id, u.email, u.name, u.email_verified_at, u.status, u.has_seen_onboarding,
           m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
           t.slug AS tenant_slug, t.contact_email, t.phone, t.address, t.category, t.city, t.website, t.review_url, t.brand_color, t.brand_logo, t.manufacturer_id, manufacturer.name AS manufacturer_name, t.status AS tenant_status
    FROM sessions s JOIN users u ON u.id = s.user_id
    JOIN memberships m ON m.user_id = u.id
    JOIN tenants t ON t.id = m.tenant_id
    LEFT JOIN tenants manufacturer ON manufacturer.id = t.manufacturer_id
    WHERE s.id_hash = ? AND s.expires_at > datetime('now')
      AND s.active_tenant_id = m.tenant_id
      AND u.status = 'active' AND u.email_verified_at IS NOT NULL AND t.status = 'active'
    ORDER BY CASE m.role WHEN 'platform_admin' THEN 0 WHEN 'manufacturer_admin' THEN 1 WHEN 'distributor_admin' THEN 2 WHEN 'seller_admin' THEN 3 WHEN 'business_owner' THEN 4 WHEN 'business_staff' THEN 5 ELSE 99 END, m.created_at ASC, m.tenant_id ASC
    LIMIT 1
  `).bind(hash).first() as Promise<AuthUserRow | null>;
}

async function findAuthUser(env: AuthBindings, email: string): Promise<AuthUserRow | null> {
  return env.DB.prepare(`
    SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status, u.has_seen_onboarding,
           m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
           t.slug AS tenant_slug, t.contact_email, t.phone, t.address, t.category, t.city, t.website, t.review_url, t.brand_color, t.brand_logo, t.manufacturer_id, manufacturer.name AS manufacturer_name, t.status AS tenant_status
    FROM users u
    JOIN memberships m ON m.user_id = u.id
    JOIN tenants t ON t.id = m.tenant_id
    LEFT JOIN tenants manufacturer ON manufacturer.id = t.manufacturer_id
    WHERE lower(u.email) = lower(?) AND u.status = 'active' AND t.status = 'active'
    ORDER BY
      CASE m.role WHEN 'platform_admin' THEN 0 WHEN 'manufacturer_admin' THEN 1 WHEN 'distributor_admin' THEN 2 WHEN 'seller_admin' THEN 3 WHEN 'business_owner' THEN 4 WHEN 'business_staff' THEN 5 ELSE 99 END,
      m.created_at ASC,
      m.tenant_id ASC
    LIMIT 1
  `).bind(email).first() as Promise<AuthUserRow | null>;
}

function publicIdentity(user: AuthUserRow) {
  return {
    user: {
      id: user.id,
      tenantId: user.tenant_id,
      email: user.email,
      name: user.name,
      role: user.role,
      hasSeenOnboarding: Boolean(user.has_seen_onboarding),
    },
    tenant: {
      id: user.tenant_id,
      type: user.tenant_type,
      name: user.tenant_name,
      slug: user.tenant_slug,
      contactEmail: user.contact_email,
      phone: user.phone || undefined,
      address: user.address || undefined,
      category: user.category || undefined,
      city: user.city || undefined,
      website: user.website || undefined,
      reviewUrl: user.review_url || undefined,
      brandColor: user.brand_color || undefined,
      brandLogo: user.brand_logo || undefined,
      manufacturerId: user.manufacturer_id || undefined,
      assignedManufacturerName: user.manufacturer_name || undefined,
      isDemo: false,
    },
  };
}

async function issueSession(c: any, userId: string, tenantId: string, role?: string) {
  const sessionSeconds = role === 'platform_admin' ? PLATFORM_ADMIN_SESSION_SECONDS : SESSION_SECONDS;
  const previous = cookieValue(c.req.raw, 'tabora_session');
  if (previous) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?')
      .bind(await sha256(previous)).run();
  }
  const raw = randomToken();
  const hash = await sha256(raw);
  await c.env.DB.prepare(
    "INSERT INTO sessions (id_hash, user_id, active_tenant_id, expires_at) VALUES (?, ?, ?, datetime('now', ?))",
  ).bind(hash, userId, tenantId, `+${sessionSeconds} seconds`).run();
  c.header('Set-Cookie', sessionCookie(raw, sessionSeconds, c.env.COOKIE_INSECURE === '1'));
}

export function registerAuthRoutes<T extends AuthBindings>(app: Hono<{ Bindings: T }>) {
  app.post('/api/auth/register', async (c: any) => {
    const body = await c.req.json().catch(() => null) as any;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const businessName = typeof body?.businessName === 'string' ? body.businessName.trim() : '';
    const tenantName = businessName || name;
    const email = normalizeEmail(body?.email);
    const phone = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const activity = body?.activity;
    if (name.length < 2 || name.length > 100 || tenantName.length < 2 || tenantName.length > 120 ||
        !EMAIL_RE.test(email) || email.length > 254 ||
        (phone.length > 0 && (phone.length < 8 || phone.length > 32)) ||
        !['fabricante', 'negocio'].includes(activity)) {
      return jsonError(c, 400, 'INVALID_REGISTRATION', 'Revisá tu nombre, el nombre del comercio, el correo y el tipo de cuenta.');
    }
    if (!await rateAllowed(c.env, email, 'register')) {
      return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
    }

    const existing = await (c.env.DB.prepare('SELECT id, name FROM users WHERE lower(email) = lower(?)')
      .bind(email).first() as Promise<{ id: string; name: string } | null>);
    if (existing) {
      return c.json({ success: true, accountExists: true }, 200, { 'Cache-Control': 'no-store' });
    }

    const userId = crypto.randomUUID();
    const tenantId = crypto.randomUUID();
    const tenantType = activity === 'fabricante' ? 'manufacturer' : 'business';
    const role = activity === 'fabricante' ? 'manufacturer_admin' : 'business_owner';
    const slugBase = tenantName.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'cuenta';
    try {
      await c.env.DB.batch([
        c.env.DB.prepare("INSERT INTO tenants (id, type, name, slug, contact_email, phone, status) VALUES (?, ?, ?, ?, ?, ?, 'active')")
          .bind(tenantId, tenantType, tenantName, `${slugBase}-${tenantId.slice(0, 8)}`, email, phone || ''),
        c.env.DB.prepare("INSERT INTO users (id, email, name, password_hash, status) VALUES (?, ?, ?, NULL, 'active')")
          .bind(userId, email, name),
        c.env.DB.prepare('INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)')
          .bind(userId, tenantId, role),
      ]);
    } catch (error) {
      logAuthStageFailure(c, 'registration_database_batch', error);
      throw error;
    }

    const sent = await sendEmailCode(c.env, userId, email, 'verify', name);
    if (!sent) {
      await c.env.DB.batch([
        c.env.DB.prepare('DELETE FROM email_otp_challenges WHERE user_id = ?').bind(userId),
        c.env.DB.prepare('DELETE FROM memberships WHERE user_id = ?').bind(userId),
        c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
        c.env.DB.prepare('DELETE FROM tenants WHERE id = ?').bind(tenantId),
      ]);
      return jsonError(c, 503, 'EMAIL_UNAVAILABLE', 'No pudimos enviar el código de verificación. No se activó la cuenta; intentá más tarde.');
    }
    return c.json({ success: true, pendingVerification: true, message: 'Te enviamos un código de seis dígitos.' }, 202);
  });

  app.get('/api/auth/invitations/:token', async (c: any) => {
    const token = c.req.param('token') || '';
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
    const tokenHash = await sha256(token);
    const invitation = await c.env.DB.prepare(`
      SELECT i.id, i.role, i.expires_at, i.used_at, i.revoked_at, t.name AS tenant_name, t.type AS tenant_type, t.status AS tenant_status
      FROM tenant_invitations i JOIN tenants t ON t.id = i.tenant_id
      WHERE i.token_hash = ?
    `).bind(tokenHash).first() as any;
    if (!invitation || invitation.used_at || invitation.revoked_at || invitation.tenant_status !== 'active' ||
        new Date(invitation.expires_at).getTime() <= Date.now()) {
      return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
    }
    return c.json({
      valid: true,
      tenantName: invitation.tenant_name,
      tenantType: invitation.tenant_type,
      role: invitation.role,
      roleLabel: invitation.role === 'business_owner' && invitation.tenant_type === 'manufacturer' ? `Alta de comercio asociado a ${invitation.tenant_name}` :
        invitation.role === 'manufacturer_staff' ? 'Administrador del taller' :
        invitation.role === 'manufacturer_viewer' ? 'Lector del taller' : 'Colaborador del comercio',
      expiresAt: invitation.expires_at,
    }, 200, { 'Cache-Control': 'no-store' });
  });

  app.post('/api/auth/invitations/:token/accept', async (c: any) => {
    const user = await authenticateRequest(c.req.raw, c.env);
    if (!user) return jsonError(c, 401, 'UNAUTHENTICATED', 'Ingresá para aceptar esta invitación.');
    const token = c.req.param('token') || '';
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'La invitación no existe o venció.');
    const tokenHash = await sha256(token);
    const invitation = await c.env.DB.prepare(`
      SELECT i.id, i.tenant_id, i.role, i.expires_at, i.used_at, i.revoked_at,
             t.type AS tenant_type, t.status AS tenant_status
      FROM tenant_invitations i JOIN tenants t ON t.id = i.tenant_id
      WHERE i.token_hash = ?
    `).bind(tokenHash).first() as any;
    if (!invitation || invitation.used_at || invitation.revoked_at || invitation.tenant_status !== 'active' ||
        new Date(invitation.expires_at).getTime() <= Date.now()) {
      return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'La invitación ya fue utilizada, venció o fue revocada.');
    }
    const allowed = (invitation.tenant_type === 'business' && invitation.role === 'business_staff') ||
      (invitation.tenant_type === 'manufacturer' && ['manufacturer_staff','manufacturer_viewer'].includes(invitation.role));
    if (!allowed) return jsonError(c, 400, 'INVITATION_INVALID', 'Este enlace requiere el flujo de alta de comercio.');
    const member = await c.env.DB.prepare('SELECT 1 AS ok FROM memberships WHERE user_id = ? AND tenant_id = ?')
      .bind(user.id, invitation.tenant_id).first();
    if (member) return jsonError(c, 409, 'ALREADY_MEMBER', 'Esta cuenta ya tiene acceso a ese espacio.');
    const consumed = await c.env.DB.prepare(
      "UPDATE tenant_invitations SET used_at = datetime('now'), used_by_user_id = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now') RETURNING id"
    ).bind(user.id, invitation.id).first();
    if (!consumed) return jsonError(c, 409, 'INVITATION_USED', 'La invitación ya fue utilizada.');
    await c.env.DB.prepare('INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)')
      .bind(user.id, invitation.tenant_id, invitation.role).run();
    const invitedIdentity = await c.env.DB.prepare(`
      SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status, u.has_seen_onboarding,
             m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
             t.slug AS tenant_slug, t.contact_email, t.phone, t.address, t.category, t.city, t.website, t.review_url, t.brand_color, t.brand_logo, t.manufacturer_id, manufacturer.name AS manufacturer_name, t.status AS tenant_status
      FROM users u JOIN memberships m ON m.user_id = u.id JOIN tenants t ON t.id = m.tenant_id
    LEFT JOIN tenants manufacturer ON manufacturer.id = t.manufacturer_id
      WHERE u.id = ? AND m.tenant_id = ? AND t.status = 'active'
    `).bind(user.id, invitation.tenant_id).first() as AuthUserRow | null;
    if (!invitedIdentity) return jsonError(c, 500, 'INVITATION_ACCEPT_FAILED', 'No pudimos activar el acceso. Pedí una nueva invitación.');
    await issueSession(c, invitedIdentity.id, invitedIdentity.tenant_id, invitedIdentity.role);
    return c.json(publicIdentity(invitedIdentity), 200, { 'Cache-Control': 'no-store' });
  });

  app.post('/api/auth/request-code', async (c: any) => {
    const body = await c.req.json().catch(() => null) as any;
    const email = normalizeEmail(body?.email);
    const invitationToken = typeof body?.invitationToken === 'string' ? body.invitationToken.trim() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const invitationBusinessName = typeof body?.businessName === 'string' ? body.businessName.trim() : '';
    if (invitationToken) {
      if (!EMAIL_RE.test(email) || email.length > 254 || name.length < 2 || name.length > 100) {
        return jsonError(c, 400, 'INVALID_INVITATION_DETAILS', 'Ingresá tu nombre y un correo válido.');
      }
      if (!/^[A-Za-z0-9_-]{40,50}$/.test(invitationToken)) {
        return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
      }
      if (!await rateAllowed(c.env, email, 'invitation_code_request')) {
        return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
      }
      const tokenHash = await sha256(invitationToken);
      const invitation = await c.env.DB.prepare(`
        SELECT i.id, i.tenant_id, i.role, i.expires_at, i.used_at, i.revoked_at,
               t.type AS tenant_type, t.status AS tenant_status
        FROM tenant_invitations i JOIN tenants t ON t.id = i.tenant_id
        WHERE i.token_hash = ?
      `).bind(tokenHash).first() as any;
      if (!invitation || invitation.used_at || invitation.revoked_at || invitation.tenant_status !== 'active' ||
          new Date(invitation.expires_at).getTime() <= Date.now()) {
        return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
      }
      const manufacturerBusinessInvite = invitation.tenant_type === 'manufacturer' && invitation.role === 'business_owner';
      if ((invitation.tenant_type === 'manufacturer' && !['manufacturer_staff','manufacturer_viewer','business_owner'].includes(invitation.role)) ||
          (invitation.tenant_type === 'business' && invitation.role !== 'business_staff') ||
          (manufacturerBusinessInvite && (invitationBusinessName.length < 2 || invitationBusinessName.length > 120))) {
        return jsonError(c, 400, 'INVITATION_INVALID', 'La invitación no tiene un rol válido para este espacio.');
      }
      const existing = await c.env.DB.prepare(
        "SELECT id, name, status FROM users WHERE email = ? COLLATE NOCASE LIMIT 1",
      ).bind(email).first() as { id: string; name: string; status: string } | null;
      if (existing?.status !== undefined && existing.status !== 'active') {
        return jsonError(c, 403, 'ACCOUNT_UNAVAILABLE', 'La cuenta no está disponible.');
      }
      if (manufacturerBusinessInvite && existing) {
        const staffMembership = await c.env.DB.prepare(`
          SELECT 1 AS found FROM memberships m JOIN tenants t ON t.id = m.tenant_id

          WHERE m.user_id = ? AND m.role = 'business_staff' AND t.type = 'business' AND t.status = 'active' LIMIT 1
        `).bind(existing.id).first();
        const ownerMembership = await c.env.DB.prepare(`
          SELECT 1 AS found FROM memberships m JOIN tenants t ON t.id = m.tenant_id

          WHERE m.user_id = ? AND m.role = 'business_owner' AND t.type = 'business' AND t.status = 'active' LIMIT 1
        `).bind(existing.id).first();
        if (staffMembership && !ownerMembership) {
          return jsonError(c, 403, 'BUSINESS_OWNER_REQUIRED', 'Aceptá el enlace desde la cuenta titular del comercio.');
        }
      }
      if (existing && !manufacturerBusinessInvite) {
        const member = await c.env.DB.prepare('SELECT 1 AS ok FROM memberships WHERE user_id = ? AND tenant_id = ?')
          .bind(existing.id, invitation.tenant_id).first();
        if (member) return jsonError(c, 409, 'ALREADY_MEMBER', 'Esta cuenta ya tiene acceso a ese espacio.');
      }
      const userId = existing?.id || crypto.randomUUID();
      if (!existing) {
        await c.env.DB.prepare("INSERT INTO users (id, email, name, password_hash, status) VALUES (?, ?, ?, NULL, 'active')")
          .bind(userId, email, name).run();
      }
      const sent = await sendEmailCode(c.env, userId, email, 'invite', existing?.name || name, invitation.id, manufacturerBusinessInvite ? invitationBusinessName : undefined);
      if (!sent) {
        if (!existing) await c.env.DB.prepare('DELETE FROM users WHERE id = ? AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = ?)')
          .bind(userId, userId).run();
        return jsonError(c, 503, 'EMAIL_UNAVAILABLE', 'No pudimos enviar el código. Intentá más tarde.');
      }
      return c.json({ success: true, message: 'Te enviamos un código para aceptar la invitación.' }, 200, { 'Cache-Control': 'no-store' });
    }
    if (!EMAIL_RE.test(email) || email.length > 254) return c.json({ success: true, message: 'Si el correo corresponde a una cuenta activa, te enviaremos un código.' });
    if (!await rateAllowed(c.env, email, 'email_code_request')) {
      return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
    }
    const user = await findAuthUser(c.env, email);
    if (user) {
      const sent = await sendEmailCode(c.env, user.id, email, user.email_verified_at ? 'login' : 'verify', user.name);
      if (!sent) return jsonError(c, 503, 'EMAIL_UNAVAILABLE', 'No pudimos enviar el código. Intentá más tarde.');
    }
    return c.json({ success: true, message: 'Si el correo corresponde a una cuenta activa, te enviamos un código.' }, 200, { 'Cache-Control': 'no-store' });
  });

  app.post('/api/auth/verify-code', async (c: any) => {
    const body = await c.req.json().catch(() => null) as any;
    const email = normalizeEmail(body?.email);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!EMAIL_RE.test(email) || email.length > 254 || !/^\d{6}$/.test(code)) {
      return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
    }
    if (!await rateAllowed(c.env, email, 'email_code_verify')) {
      return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
    }
    const invitationToken = typeof body?.invitationToken === 'string' ? body.invitationToken.trim() : '';
    let challengeQuery = c.env.DB.prepare(
      "SELECT id, user_id, code_hash, attempts, invitation_id, invitation_business_name FROM email_otp_challenges WHERE email = ? AND invitation_id IS NULL AND used_at IS NULL AND expires_at > datetime('now') ORDER BY created_at DESC LIMIT 1",
    ).bind(email);
    if (invitationToken) {
      if (!/^[A-Za-z0-9_-]{40,50}$/.test(invitationToken)) {
        return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
      }
      const invitationHash = await sha256(invitationToken);
      challengeQuery = c.env.DB.prepare(
        "SELECT ch.id, ch.user_id, ch.code_hash, ch.attempts, ch.invitation_id, ch.invitation_business_name FROM email_otp_challenges ch JOIN tenant_invitations i ON i.id = ch.invitation_id WHERE ch.email = ? AND i.token_hash = ? AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > datetime('now') AND ch.used_at IS NULL AND ch.expires_at > datetime('now') ORDER BY ch.created_at DESC LIMIT 1",
      ).bind(email, invitationHash);
    }
    const challenge = await (challengeQuery.first() as Promise<{ id: string; user_id: string; code_hash: string; attempts: number; invitation_id: string | null; invitation_business_name: string | null } | null>);
    if (!challenge || challenge.attempts >= 5) return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
    const suppliedHash = await emailCodeHash(c.env, challenge.id, code);
    if (suppliedHash !== challenge.code_hash) {
      await c.env.DB.prepare(
        "UPDATE email_otp_challenges SET attempts = attempts + 1, used_at = CASE WHEN attempts + 1 >= 5 THEN datetime('now') ELSE used_at END WHERE id = ? AND used_at IS NULL",
      ).bind(challenge.id).run();
      return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
    }
    const consumed = await (c.env.DB.prepare(
      "UPDATE email_otp_challenges SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now') AND attempts < 5 RETURNING user_id, email, invitation_id, invitation_business_name",
    ).bind(challenge.id).first() as Promise<{ user_id: string; email: string; invitation_id: string | null; invitation_business_name: string | null } | null>);
    if (!consumed) return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
    await c.env.DB.prepare("UPDATE users SET email_verified_at = COALESCE(email_verified_at, datetime('now')) WHERE id = ? AND status = 'active'")
      .bind(consumed.user_id).run();

    if (consumed.invitation_id) {
      const invitation = await c.env.DB.prepare(`
        SELECT i.id, i.tenant_id, i.role, i.expires_at, i.used_at, i.revoked_at, t.type AS tenant_type, t.name AS tenant_name, t.status AS tenant_status
        FROM tenant_invitations i JOIN tenants t ON t.id = i.tenant_id
        WHERE i.id = ?
      `).bind(consumed.invitation_id).first() as any;
      if (!invitation || invitation.used_at || invitation.revoked_at || invitation.tenant_status !== 'active' ||
          new Date(invitation.expires_at).getTime() <= Date.now()) {
        return jsonError(c, 400, 'INVITATION_EXPIRED', 'La invitación venció o ya fue utilizada. Pedí una nueva.');
      }
      if (invitation.tenant_type === 'manufacturer' && invitation.role === 'business_owner') {
        const requestedBusinessName = typeof consumed.invitation_business_name === 'string' ? consumed.invitation_business_name.trim() : '';
        const existingBusiness = await c.env.DB.prepare(`
          SELECT t.id, t.name, t.slug, t.review_url, t.manufacturer_id
          FROM memberships m JOIN tenants t ON t.id = m.tenant_id

          WHERE m.user_id = ? AND m.role = 'business_owner' AND t.type = 'business' AND t.status = 'active'
          ORDER BY m.created_at ASC LIMIT 1
        `).bind(consumed.user_id).first() as { id: string; name: string; slug: string; review_url: string | null; manufacturer_id: string | null } | null;
        const conflictingCartel = existingBusiness ? await c.env.DB.prepare(
          "SELECT 1 AS found FROM cartels WHERE business_id = ? AND manufacturer_id IS NOT NULL AND manufacturer_id != ? LIMIT 1"
        ).bind(existingBusiness.id, invitation.tenant_id).first() : null;
        if ((existingBusiness?.manufacturer_id && existingBusiness.manufacturer_id !== invitation.tenant_id) || conflictingCartel) {
          return jsonError(c, 409, 'BUSINESS_ALREADY_LINKED', 'Este comercio ya está vinculado a otro fabricante. Contactá a soporte para cambiar la vinculación.');
        }
        if (!existingBusiness && (requestedBusinessName.length < 2 || requestedBusinessName.length > 120)) {
          return jsonError(c, 400, 'BUSINESS_NAME_REQUIRED', 'Ingresá el nombre del comercio para completar el alta.');
        }
        const businessId = existingBusiness?.id || crypto.randomUUID();
        const businessName = existingBusiness?.name || requestedBusinessName;
        const slugBase = businessName.toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'comercio';
        const slug = existingBusiness?.slug || `${slugBase}-${businessId.slice(0, 8)}`;
        const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
        let shortCode = '';
        for (let attempt = 0; attempt < 8; attempt++) {
          const bytes = crypto.getRandomValues(new Uint8Array(16));
          let candidate = '';
          for (const byte of bytes) {
            candidate += alphabet[byte % alphabet.length];
            if (candidate.length === 7) break;
          }
          const collision = await c.env.DB.prepare('SELECT id FROM cartels WHERE short_code = ? UNION ALL SELECT id FROM business_staff WHERE short_code = ? LIMIT 1').bind(candidate, candidate).first();
          if (!collision) { shortCode = candidate; break; }
        }
        if (!shortCode) return jsonError(c, 503, 'CODE_GENERATION_FAILED', 'No pudimos preparar el nuevo cartel. Pedí otro enlace al fabricante.');
        const cartelId = crypto.randomUUID();
        const previousDestination = existingBusiness ? await c.env.DB.prepare("SELECT target_url FROM cartels WHERE business_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1").bind(existingBusiness.id).first() as {target_url:string} | null : null;
        const destination = existingBusiness?.review_url || previousDestination?.target_url || 'https://www.google.com/maps';
        const invitationUse = c.env.DB.prepare(
          "UPDATE tenant_invitations SET used_at = datetime('now'), used_by_user_id = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')"
        ).bind(consumed.user_id, invitation.id);
        const statements = [invitationUse];
        if (!existingBusiness) {
          statements.push(c.env.DB.prepare(`
            INSERT INTO tenants (id, type, name, slug, contact_email, status, manufacturer_id)
            SELECT ?, 'business', ?, ?, ?, 'active', ?
            WHERE EXISTS (SELECT 1 FROM tenant_invitations WHERE id = ? AND used_by_user_id = ? AND used_at IS NOT NULL)
              AND NOT EXISTS (
                SELECT 1 FROM memberships m JOIN tenants existing_tenant ON existing_tenant.id = m.tenant_id
                WHERE m.user_id = ? AND m.role = 'business_owner'
                  AND existing_tenant.type = 'business' AND existing_tenant.status = 'active'
              )
          `).bind(businessId, businessName, slug, consumed.email, invitation.tenant_id, invitation.id, consumed.user_id, consumed.user_id));
          statements.push(c.env.DB.prepare(`
            INSERT INTO memberships (user_id, tenant_id, role)
            SELECT ?, ?, 'business_owner'
            WHERE EXISTS (SELECT 1 FROM tenants WHERE id = ? AND manufacturer_id = ?)
          `).bind(consumed.user_id, businessId, businessId, invitation.tenant_id));
        } else {
          statements.push(c.env.DB.prepare(`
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
          `).bind(invitation.tenant_id, businessId, invitation.tenant_id, invitation.tenant_id, invitation.id, consumed.user_id));
        }
        statements.push(c.env.DB.prepare(`
          INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id)
          SELECT ?, ?, ?, ?, ?, 'Cartel nuevo', '', ?, 'active', 1, 1, ?
          WHERE EXISTS (SELECT 1 FROM tenants WHERE id = ? AND manufacturer_id = ?)
            AND EXISTS (SELECT 1 FROM tenant_invitations WHERE id = ? AND used_by_user_id = ? AND used_at IS NOT NULL)
        `).bind(cartelId, businessId, businessId, invitation.tenant_id, shortCode, destination, cartelId, businessId, invitation.tenant_id, invitation.id, consumed.user_id));
        const results = await c.env.DB.batch(statements);
        const invitationConsumed = Number((results[0] as any)?.meta?.changes || 0) === 1;
        const businessReady = existingBusiness
          ? Number((results[1] as any)?.meta?.changes || 0) === 1
          : Number((results[1] as any)?.meta?.changes || 0) === 1 && Number((results[2] as any)?.meta?.changes || 0) === 1;
        const cartelCreated = Number((results[existingBusiness ? 2 : 3] as any)?.meta?.changes || 0) === 1;
        if (!invitationConsumed) return jsonError(c, 400, 'INVITATION_USED', 'El enlace ya fue utilizado o venció.');
        if (!businessReady || !cartelCreated) {
          await c.env.DB.prepare(
            "UPDATE tenant_invitations SET used_at = NULL, used_by_user_id = NULL WHERE id = ? AND used_by_user_id = ? AND used_at IS NOT NULL"
          ).bind(invitation.id, consumed.user_id).run();
          return jsonError(c, 409, 'BUSINESS_ALREADY_LINKED', 'El comercio quedó vinculado a otro fabricante antes de aceptar esta invitación. No se aplicaron cambios.');
        }
        const businessUser = await c.env.DB.prepare(`
          SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status,
                 m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
                 t.slug AS tenant_slug, t.contact_email, t.review_url, t.brand_color, t.brand_logo, t.manufacturer_id, manufacturer.name AS manufacturer_name, t.status AS tenant_status
          FROM users u JOIN memberships m ON m.user_id = u.id JOIN tenants t ON t.id = m.tenant_id
    LEFT JOIN tenants manufacturer ON manufacturer.id = t.manufacturer_id
          WHERE u.id = ? AND m.tenant_id = ? AND t.status = 'active'
        `).bind(consumed.user_id, businessId).first() as AuthUserRow | null;
        if (!businessUser) return jsonError(c, 500, 'INVITATION_ACCEPT_FAILED', 'No pudimos activar el comercio. Pedí un nuevo enlace al fabricante.');
        await issueSession(c, businessUser.id, businessUser.tenant_id, businessUser.role);
        return c.json({ ...publicIdentity(businessUser), cartel: { id: cartelId, shortCode } }, 200, { 'Cache-Control': 'no-store' });
      }
      const results = await c.env.DB.batch([
        c.env.DB.prepare(`
          UPDATE tenant_invitations SET used_at = datetime('now'), used_by_user_id = ?
          WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > datetime('now')
        `).bind(consumed.user_id, invitation.id),
        c.env.DB.prepare(`
          INSERT OR IGNORE INTO memberships (user_id, tenant_id, role)
          SELECT ?, tenant_id, role FROM tenant_invitations
          WHERE id = ? AND used_by_user_id = ? AND used_at IS NOT NULL
        `).bind(consumed.user_id, invitation.id, consumed.user_id),
      ]);
      if (Number((results[0] as any)?.meta?.changes || 0) !== 1) {
        return jsonError(c, 400, 'INVITATION_USED', 'La invitación ya fue utilizada o venció.');
      }
      const invitedUser = await c.env.DB.prepare(`
        SELECT u.id, u.email, u.name, u.email_verified_at, u.status,
               m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
               t.slug AS tenant_slug, t.contact_email, t.status AS tenant_status
        FROM users u JOIN memberships m ON m.user_id = u.id
        JOIN tenants t ON t.id = m.tenant_id

        WHERE u.id = ? AND m.tenant_id = ? AND u.status = 'active' AND t.status = 'active'
      `).bind(consumed.user_id, invitation.tenant_id).first() as AuthUserRow | null;
      if (!invitedUser) return jsonError(c, 500, 'INVITATION_ACCEPT_FAILED', 'No pudimos activar tu acceso. Pedí una nueva invitación.');
      await issueSession(c, invitedUser.id, invitedUser.tenant_id, invitedUser.role);
      return c.json(publicIdentity(invitedUser), 200, { 'Cache-Control': 'no-store' });
    }

    const user = await findAuthUser(c.env, consumed.email);
    if (!user || user.id !== consumed.user_id || user.tenant_status !== 'active') {
      return jsonError(c, 403, 'ACCOUNT_UNAVAILABLE', 'La cuenta no está disponible.');
    }
    await issueSession(c, user.id, user.tenant_id, user.role);
    return c.json(publicIdentity(user), 200, { 'Cache-Control': 'no-store' });
  });

  app.post('/api/auth/callback', async (c: any) => {
    const body = await c.req.json().catch(() => null) as any;
    const token = typeof body?.token === 'string' ? body.token : '';
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return jsonError(c, 400, 'INVALID_TOKEN', 'El enlace no es válido o venció.');
    const tokenHash = await sha256(token);
    const consumed = await (c.env.DB.prepare(
      "UPDATE magic_link_tokens SET used_at = datetime('now') WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now') RETURNING user_id, email",
    ).bind(tokenHash).first() as Promise<{ user_id: string | null; email: string } | null>);
    if (!consumed?.user_id) return jsonError(c, 400, 'INVALID_TOKEN', 'El enlace no es válido o venció.');
    await c.env.DB.prepare("UPDATE users SET email_verified_at = COALESCE(email_verified_at, datetime('now')) WHERE id = ? AND status = 'active'")
      .bind(consumed.user_id).run();
    const user = await findAuthUser(c.env, consumed.email);
    if (!user || user.id !== consumed.user_id || user.tenant_status !== 'active') {
      return jsonError(c, 403, 'ACCOUNT_UNAVAILABLE', 'La cuenta no está disponible.');
    }
    await issueSession(c, user.id, user.tenant_id, user.role);
    return c.json(publicIdentity(user));
  });

  // Las contraseñas dejaron de ser un método de acceso. El endpoint antiguo
  // responde 410 para clientes desactualizados sin volver a validar credenciales.
  app.post('/api/auth/login-credentials', async (c: any) =>
    jsonError(c, 410, 'PASSWORD_LOGIN_RETIRED', 'El acceso ahora se realiza mediante un código de seis dígitos enviado a tu correo.'));

  app.get('/api/me', async (c: any) => {
    const raw = cookieValue(c.req.raw, 'tabora_session');
    if (!raw) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
    const hash = await sha256(raw);
    const row = await (c.env.DB.prepare(`
      SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status, u.has_seen_onboarding,
             m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
             t.slug AS tenant_slug, t.contact_email, t.phone, t.address, t.category, t.city, t.website, t.review_url, t.brand_color, t.brand_logo, t.manufacturer_id, manufacturer.name AS manufacturer_name, t.status AS tenant_status
      FROM sessions s JOIN users u ON u.id = s.user_id
      JOIN memberships m ON m.user_id = u.id
      JOIN tenants t ON t.id = m.tenant_id
      LEFT JOIN tenants manufacturer ON manufacturer.id = t.manufacturer_id
      WHERE s.id_hash = ? AND s.expires_at > datetime('now')
        AND s.active_tenant_id = m.tenant_id
        AND u.status = 'active' AND u.email_verified_at IS NOT NULL AND t.status = 'active'
      ORDER BY CASE m.role WHEN 'platform_admin' THEN 0 WHEN 'manufacturer_admin' THEN 1 ELSE 2 END
      LIMIT 1
    `).bind(hash).first() as Promise<AuthUserRow | null>);
    if (!row) return jsonError(c, 401, 'SESSION_EXPIRED', 'La sesión venció. Volvé a ingresar.');
    return c.json(publicIdentity(row));
  });

  app.get('/api/auth/tenants', async (c: any) => {
    const user = await authenticateRequest(c.req.raw, c.env);
    if (!user) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
    const rows = await c.env.DB.prepare(`
      SELECT t.id, t.type, t.name, t.slug, m.role
      FROM memberships m JOIN tenants t ON t.id = m.tenant_id

      WHERE m.user_id = ? AND t.status = 'active'
      ORDER BY t.name COLLATE NOCASE ASC, t.id ASC
    `).bind(user.id).all();
    return c.json({
      activeTenantId: user.tenant_id,
      tenants: (rows.results || []).map((row: any) => ({
        id: row.id, type: row.type, name: row.name, slug: row.slug, role: row.role,
      })),
    }, 200, { 'Cache-Control': 'no-store' });
  });

  app.post('/api/auth/create-tenant', async (c: any) => {
    const current = await authenticateRequest(c.req.raw, c.env);
    if (!current || !['business_owner', 'manufacturer_admin'].includes(current.role)) {
      return jsonError(c, 403, 'TENANT_CREATION_DENIED', 'Solo el titular de un comercio o fabricante puede crear otro espacio.');
    }
    const body = await c.req.json().catch(() => null) as any;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const type = body?.type;
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    if (name.length < 2 || name.length > 100 || !['business', 'manufacturer'].includes(type) || phone.length > 32) {
      return jsonError(c, 400, 'INVALID_TENANT', 'Revisá el nombre, tipo de espacio y teléfono.');
    }

    const tenantId = crypto.randomUUID();
    const role = type === 'manufacturer' ? 'manufacturer_admin' : 'business_owner';
    const slugBase = name.toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'espacio';
    const slug = `${slugBase}-${tenantId.slice(0, 8)}`;
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO tenants (id, type, name, slug, contact_email, phone, status) VALUES (?, ?, ?, ?, ?, ?, 'active')")
        .bind(tenantId, type, name, slug, current.email, phone || null),
      c.env.DB.prepare('INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)')
        .bind(current.id, tenantId, role),
    ]);

    const raw = cookieValue(c.req.raw, 'tabora_session');
    if (!raw) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
    await c.env.DB.prepare("UPDATE sessions SET active_tenant_id = ? WHERE id_hash = ? AND user_id = ? AND expires_at > datetime('now')")
      .bind(tenantId, await sha256(raw), current.id).run();

    const created = await c.env.DB.prepare(`
      SELECT u.id, u.email, u.name, u.email_verified_at, u.status,
             m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
             t.slug AS tenant_slug, t.contact_email, t.status AS tenant_status
      FROM users u JOIN memberships m ON m.user_id = u.id
      JOIN tenants t ON t.id = m.tenant_id

      WHERE u.id = ? AND m.tenant_id = ? AND t.status = 'active'
    `).bind(current.id, tenantId).first() as AuthUserRow | null;
    if (!created) return jsonError(c, 500, 'TENANT_CREATION_FAILED', 'No pudimos abrir el nuevo espacio.');
    return c.json(publicIdentity(created), 201, { 'Cache-Control': 'no-store' });
  });

  app.post('/api/auth/active-tenant', async (c: any) => {
    const current = await authenticateRequest(c.req.raw, c.env);
    if (!current) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
    const body = await c.req.json().catch(() => null) as any;
    const tenantId = typeof body?.tenantId === 'string' ? body.tenantId.trim() : '';
    if (!tenantId || tenantId.length > 128) return jsonError(c, 400, 'INVALID_TENANT', 'Seleccioná un comercio válido.');
    const hash = await sha256(cookieValue(c.req.raw, 'tabora_session') || '');
    const result = await c.env.DB.prepare(`
      UPDATE sessions SET active_tenant_id = ?
      WHERE id_hash = ? AND user_id = ? AND expires_at > datetime('now')
        AND EXISTS (
          SELECT 1 FROM memberships m JOIN tenants t ON t.id = m.tenant_id

          WHERE m.user_id = sessions.user_id AND m.tenant_id = ? AND t.status = 'active'
        )
      RETURNING user_id
    `).bind(tenantId, hash, current.id, tenantId).first() as { user_id: string } | null;
    if (!result) return jsonError(c, 403, 'TENANT_ACCESS_DENIED', 'No tenés acceso a ese comercio.');
    const user = await c.env.DB.prepare(`
      SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status,
             m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
             t.slug AS tenant_slug, t.contact_email, t.status AS tenant_status
      FROM users u JOIN memberships m ON m.user_id = u.id
      JOIN tenants t ON t.id = m.tenant_id

      WHERE u.id = ? AND m.tenant_id = ? AND u.status = 'active'
        AND u.email_verified_at IS NOT NULL AND t.status = 'active'
    `).bind(result.user_id, tenantId).first() as AuthUserRow | null;
    if (!user) return jsonError(c, 403, 'TENANT_ACCESS_DENIED', 'La cuenta no está disponible en ese comercio.');
    return c.json(publicIdentity(user), 200, { 'Cache-Control': 'no-store' });
  });

  app.post('/api/auth/logout', async (c: any) => {
    const raw = cookieValue(c.req.raw, 'tabora_session');
    if (raw) await c.env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(raw)).run();
    c.header('Set-Cookie', sessionCookie('', 0, c.env.COOKIE_INSECURE === '1'));
    return c.body(null, 204);
  });

  app.post('/api/auth/login-direct', async (c: any) =>
    jsonError(c, 403, 'DEMO_LOGIN_DISABLED', 'El acceso directo de demostración está deshabilitado. Usá una cuenta verificada.'));
}
