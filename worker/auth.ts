import type { Hono } from 'hono';
import { sendSecurityAlert, sendTransactionalEmail } from './email';

export interface AuthBindings {
  DB: D1Database;
  KV: KVNamespace;
  APP_BASE_URL?: string;
  MAIL_FROM_REVIEWS?: string;
  MAIL_FROM_SECURITY?: string;
  RESEND_API_KEY?: string;
  COOKIE_INSECURE?: string;
}

export interface AuthUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  email_verified_at: string | null;
  status: string;
  tenant_id: string;
  role: string;
  tenant_name: string;
  tenant_type: string;
  tenant_slug: string;
  contact_email: string;
  tenant_status: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const MAGIC_SECONDS = 60 * 15;
const PBKDF2_ITERATIONS = 600000;
const DUMMY_PASSWORD_HASH = 'pbkdf2$600000$AQEBAQEBAQEBAQEBAQEBAQ==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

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

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [algorithm, iterationText, saltText, expectedText] = stored.split('$');
    const iterations = Number(iterationText);
    if (algorithm !== 'pbkdf2' || !Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000 || !saltText || !expectedText) return false;
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(saltText) as unknown as BufferSource, iterations },
      key,
      256,
    );
    if (iterations < PBKDF2_ITERATIONS) {
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: PBKDF2_ITERATIONS - iterations },
        key,
        256,
      );
    }
    const actual = new Uint8Array(bits);
    const expected = fromBase64(expectedText);
    if (actual.length !== 32 || expected.length !== actual.length) return false;
    let difference = 0;
    for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
    return difference === 0;
  } catch {
    return false;
  }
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

export async function authenticateRequest(request: Request, env: AuthBindings): Promise<AuthUserRow | null> {
  const raw = cookieValue(request, 'tabora_session');
  if (!raw) return null;
  const hash = await sha256(raw);
  return env.DB.prepare(`
    SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status,
           m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
           t.slug AS tenant_slug, t.contact_email, t.status AS tenant_status
    FROM sessions s JOIN users u ON u.id = s.user_id
    JOIN memberships m ON m.user_id = u.id
    JOIN tenants t ON t.id = m.tenant_id
    WHERE s.id_hash = ? AND s.expires_at > datetime('now')
      AND s.active_tenant_id = m.tenant_id
      AND u.status = 'active' AND u.email_verified_at IS NOT NULL AND t.status = 'active'
    ORDER BY CASE m.role WHEN 'platform_admin' THEN 0 WHEN 'manufacturer_admin' THEN 1 WHEN 'distributor_admin' THEN 2 WHEN 'seller_admin' THEN 3 WHEN 'business_owner' THEN 4 WHEN 'business_staff' THEN 5 ELSE 99 END, m.created_at ASC, m.tenant_id ASC
    LIMIT 1
  `).bind(hash).first() as Promise<AuthUserRow | null>;
}

async function findAuthUser(env: AuthBindings, email: string): Promise<AuthUserRow | null> {
  return env.DB.prepare(`
    SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status,
           m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
           t.slug AS tenant_slug, t.contact_email, t.status AS tenant_status
    FROM users u
    JOIN memberships m ON m.user_id = u.id
    JOIN tenants t ON t.id = m.tenant_id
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
    },
    tenant: {
      id: user.tenant_id,
      type: user.tenant_type,
      name: user.tenant_name,
      slug: user.tenant_slug,
      contactEmail: user.contact_email,
      isDemo: false,
    },
  };
}

async function issueSession(c: any, userId: string, tenantId: string) {
  const previous = cookieValue(c.req.raw, 'tabora_session');
  if (previous) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?')
      .bind(await sha256(previous)).run();
  }
  const raw = randomToken();
  const hash = await sha256(raw);
  await c.env.DB.prepare(
    "INSERT INTO sessions (id_hash, user_id, active_tenant_id, expires_at) VALUES (?, ?, ?, datetime('now', ?))",
  ).bind(hash, userId, tenantId, `+${SESSION_SECONDS} seconds`).run();
  c.header('Set-Cookie', sessionCookie(raw, SESSION_SECONDS, c.env.COOKIE_INSECURE === '1'));
}

export function registerAuthRoutes<T extends AuthBindings>(app: Hono<{ Bindings: T }>) {
  app.post('/api/auth/register', async (c: any) => {
    const body = await c.req.json().catch(() => null) as any;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = normalizeEmail(body?.email);
    const password = typeof body?.password === 'string' ? body.password : '';
    const phone = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
    const activity = body?.activity;
    if (name.length < 2 || name.length > 100 || !EMAIL_RE.test(email) || email.length > 254 ||
        password.length < 15 || password.length > 128 || phone.length < 8 || phone.length > 32 ||
        !['fabricante', 'negocio'].includes(activity)) {
      return jsonError(c, 400, 'INVALID_REGISTRATION', 'Revisá los datos. La contraseña debe tener al menos 15 caracteres.');
    }
    if (!await rateAllowed(c.env, email, 'register')) {
      return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
    }
    const existing = await (c.env.DB.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').bind(email).first() as Promise<{ id: string } | null>);
    if (existing) {
      const token = await createMagicToken(c.env, existing.id, email);
      const link = `${c.env.APP_BASE_URL || 'https://reviews.tabora.ar'}/login?token=${encodeURIComponent(token)}`;
      const mail = await sendTransactionalEmail(c.env, 'reviews', {
        to: email,
        subject: 'Tu enlace seguro para ingresar a Tábora Reviews',
        text: `Usá este enlace para confirmar tu correo o ingresar. Vence en 15 minutos: ${link}\n\nSi no solicitaste el acceso, ignorá este mensaje.`,
      });
      if (!mail.ok) return jsonError(c, 503, 'EMAIL_UNAVAILABLE', 'No pudimos enviar el correo. Intentá más tarde.');
      return c.json({ success: true, pendingVerification: true }, 202);
    }
    const userId = crypto.randomUUID();
    const tenantId = crypto.randomUUID();
    const tenantType = activity === 'fabricante' ? 'manufacturer' : 'business';
    const role = activity === 'fabricante' ? 'manufacturer_admin' : 'business_owner';
    const slugBase = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'cuenta';
    let passwordHash: string;
    try {
      passwordHash = await hashPassword(password);
    } catch (error) {
      logAuthStageFailure(c, 'registration_password_hash', error);
      throw error;
    }
    try {
      await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO tenants (id, type, name, slug, contact_email, phone, status) VALUES (?, ?, ?, ?, ?, ?, 'active')")
        .bind(tenantId, tenantType, name, `${slugBase}-${tenantId.slice(0, 8)}`, email, phone),
      c.env.DB.prepare('INSERT INTO users (id, email, name, password_hash, status) VALUES (?, ?, ?, ?, \'active\')')
        .bind(userId, email, name, passwordHash),
      c.env.DB.prepare('INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)')
        .bind(userId, tenantId, role),
      ]);
    } catch (error) {
      logAuthStageFailure(c, 'registration_database_batch', error);
      throw error;
    }
    let token: string;
    try {
      token = await createMagicToken(c.env, userId, email);
    } catch (error) {
      logAuthStageFailure(c, 'registration_magic_token', error);
      throw error;
    }
    const link = `${c.env.APP_BASE_URL || 'https://reviews.tabora.ar'}/login?token=${encodeURIComponent(token)}`;
    const mail = await sendTransactionalEmail(c.env, 'reviews', {
      to: email,
      subject: 'Confirmá tu correo para activar Tábora Reviews',
      text: `Hola ${name}. Para confirmar tu correo y activar tu cuenta, abrí este enlace (vence en 15 minutos): ${link}\n\nSi no creaste esta cuenta, ignorá este mensaje.`,
    });
    if (!mail.ok) {
      await c.env.DB.batch([
        c.env.DB.prepare('DELETE FROM memberships WHERE user_id = ?').bind(userId),
        c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
        c.env.DB.prepare('DELETE FROM tenants WHERE id = ?').bind(tenantId),
      ]);
      return jsonError(c, 503, 'EMAIL_UNAVAILABLE', 'No pudimos enviar el correo de verificación. No se activó la cuenta; intentá más tarde.');
    }
    return c.json({ success: true, pendingVerification: true }, 202);
  });

  app.post('/api/auth/magic-link', async (c: any) => {
    const body = await c.req.json().catch(() => null) as any;
    const email = normalizeEmail(body?.email);
    if (!EMAIL_RE.test(email) || email.length > 254) return c.json({ success: true });
    if (!await rateAllowed(c.env, email, 'magic')) {
      return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
    }
    const user = await findAuthUser(c.env, email);
    if (user?.email_verified_at) {
      const token = await createMagicToken(c.env, user.id, email);
      const link = `${c.env.APP_BASE_URL || 'https://reviews.tabora.ar'}/login?token=${encodeURIComponent(token)}`;
      await sendTransactionalEmail(c.env, 'reviews', {
        to: email,
        subject: 'Tu enlace seguro para ingresar a Tábora Reviews',
        text: `Usá este enlace para ingresar. Vence en 15 minutos: ${link}\n\nSi no solicitaste el acceso, ignorá este mensaje.`,
      });
    }
    return c.json({ success: true, message: 'Si el correo corresponde a una cuenta activa, recibirás un enlace.' });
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
    await issueSession(c, user.id, user.tenant_id);
    return c.json(publicIdentity(user));
  });

  app.post('/api/auth/login-credentials', async (c: any) => {
    const body = await c.req.json().catch(() => null) as any;
    const email = normalizeEmail(body?.username);
    const password = typeof body?.pass === 'string' ? body.pass : '';
    if (!EMAIL_RE.test(email) || !password || password.length > 128) {
      return jsonError(c, 401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
    }
    if (!await rateAllowed(c.env, email, 'password')) {
      return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
    }
    const user = await findAuthUser(c.env, email);
    const passwordValid = await verifyPassword(password, user?.password_hash || DUMMY_PASSWORD_HASH);
    if (!user || !user.email_verified_at || !user.password_hash || !passwordValid) {
      return jsonError(c, 401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
    }
    const storedIterations = Number(user.password_hash.split(String.fromCharCode(36))[1]);
    if (storedIterations < PBKDF2_ITERATIONS) {
      const upgradedHash = await hashPassword(password);
      await c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?')
        .bind(upgradedHash, user.id, user.password_hash).run();
    }
    await issueSession(c, user.id, user.tenant_id);
    return c.json(publicIdentity(user));
  });

  app.get('/api/me', async (c: any) => {
    const raw = cookieValue(c.req.raw, 'tabora_session');
    if (!raw) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
    const hash = await sha256(raw);
    const row = await (c.env.DB.prepare(`
      SELECT u.id, u.email, u.name, u.password_hash, u.email_verified_at, u.status,
             m.tenant_id, m.role, t.name AS tenant_name, t.type AS tenant_type,
             t.slug AS tenant_slug, t.contact_email, t.status AS tenant_status
      FROM sessions s JOIN users u ON u.id = s.user_id
      JOIN memberships m ON m.user_id = u.id
      JOIN tenants t ON t.id = m.tenant_id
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
