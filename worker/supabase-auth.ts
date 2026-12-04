/**
 * Supabase Auth HTTP compatibility layer.
 *
 * This layer is deliberately feature-flagged. When enabled it owns the complete
 * auth surface below; unknown auth routes fail closed instead of falling through
 * to the legacy D1 implementation.
 */
import type { Hono } from 'hono';
import {
  bootstrapSupabaseInitialTenant,
  createSupabaseAuthUser,
  deleteSupabaseAuthUser,
  requestSupabaseEmailOtp,
  signOutSupabaseSession,
  SupabaseRequestError,
  supabaseServiceRest,
  verifySupabaseEmailOtp,
  type SupabaseBindings,
  type SupabaseSignupMetadata,
} from './supabase';
import {
  clearedSupabaseSessionCookie,
  resolveSupabaseSession,
  setSupabaseSessionCookie,
  type SupabaseSessionBindings,
} from './supabase-auth-session';

interface SupabaseAuthEnv extends SupabaseSessionBindings {
  KV: KVNamespace;
  SUPABASE_AUTH_ENABLED?: string;
}

interface PendingSignup {
  full_name: string;
  business_name: string;
  activity: 'fabricante' | 'negocio';
  phone?: string;
}

interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  has_seen_onboarding: boolean;
  email_verified_at: string | null;
}

interface MembershipRow {
  tenant_id: string;
  role: string;
  created_at: string;
}

interface TenantRow {
  id: string;
  type: 'platform' | 'manufacturer' | 'business';
  name: string;
  slug: string;
  contact_email: string;
  phone: string | null;
  status: string;
  review_url: string | null;
  brand_color: string | null;
  brand_logo: string | null;
  manufacturer_id: string | null;
  address: string | null;
  category: string | null;
  city: string | null;
  website: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIGNUP_TTL_SECONDS = 60 * 60 * 24;
const AUTH_CODE_TTL_SECONDS = 15 * 60;

function jsonError(c: any, status: number, code: string, message: string) {
  return c.json({ error: { code, message } }, status, { 'Cache-Control': 'no-store' });
}

function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function rateAllowed(env: SupabaseAuthEnv, email: string, action: string, limit = 5): Promise<boolean> {
  const key = `supabase-auth:rate:${action}:${await digest(email)}`;
  const current = Number(await env.KV.get(key) || '0');
  if (current >= limit) return false;
  await env.KV.put(key, String(current + 1), { expirationTtl: AUTH_CODE_TTL_SECONDS });
  return true;
}

async function pendingSignupKey(email: string): Promise<string> {
  return `supabase-auth:signup:${await digest(email)}`;
}

function asPendingSignup(value: unknown): PendingSignup | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (
    typeof data.full_name !== 'string' ||
    typeof data.business_name !== 'string' ||
    !['fabricante', 'negocio'].includes(String(data.activity)) ||
    (data.phone !== undefined && typeof data.phone !== 'string')
  ) return null;
  return {
    full_name: data.full_name,
    business_name: data.business_name,
    activity: data.activity as PendingSignup['activity'],
    ...(typeof data.phone === 'string' ? { phone: data.phone } : {}),
  };
}

async function loadIdentity(env: SupabaseBindings, userId: string, activeTenantId?: string) {
  const profiles = await supabaseServiceRest<ProfileRow[]>(
    env,
    `profiles?select=id,email,display_name,has_seen_onboarding,email_verified_at&id=eq.${encodeURIComponent(userId)}&limit=1`,
  );
  const profile = profiles[0];
  if (!profile || !profile.email_verified_at) return null;

  const memberships = await supabaseServiceRest<MembershipRow[]>(
    env,
    `memberships?select=tenant_id,role,created_at&user_id=eq.${encodeURIComponent(userId)}&order=created_at.asc`,
  );
  if (!memberships.length) return null;

  const ids = [...new Set(memberships.map((membership) => membership.tenant_id))];
  const tenantFilter = ids.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
  const tenants = await supabaseServiceRest<TenantRow[]>(
    env,
    `tenants?select=id,type,name,slug,contact_email,phone,status,review_url,brand_color,brand_logo,manufacturer_id,address,category,city,website&id=in.(${tenantFilter})&status=eq.active`,
  );
  const activeMembership = memberships.find((membership) => membership.tenant_id === activeTenantId && tenants.some((tenant) => tenant.id === membership.tenant_id))
    || memberships.find((membership) => tenants.some((tenant) => tenant.id === membership.tenant_id));
  if (!activeMembership) return null;
  const tenant = tenants.find((item) => item.id === activeMembership.tenant_id);
  if (!tenant) return null;

  const user = {
    id: profile.id,
    tenantId: tenant.id,
    email: profile.email,
    name: profile.display_name || 'Usuario',
    role: activeMembership.role,
    hasSeenOnboarding: Boolean(profile.has_seen_onboarding),
  };
  const publicTenant = {
    id: tenant.id,
    type: tenant.type,
    name: tenant.name,
    slug: tenant.slug,
    contactEmail: tenant.contact_email,
    phone: tenant.phone || undefined,
    address: tenant.address || undefined,
    category: tenant.category || undefined,
    city: tenant.city || undefined,
    website: tenant.website || undefined,
    reviewUrl: tenant.review_url || undefined,
    brandColor: tenant.brand_color || undefined,
    brandLogo: tenant.brand_logo || undefined,
    manufacturerId: tenant.manufacturer_id || undefined,
    isDemo: false,
  };

  return {
    user,
    tenant: publicTenant,
    activeTenantId: tenant.id,
    tenants: memberships
      .map((membership) => {
        const item = tenants.find((candidate) => candidate.id === membership.tenant_id);
        return item ? { id: item.id, type: item.type, name: item.name, slug: item.slug, role: membership.role } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null),
  };
}

function enabled(env: SupabaseAuthEnv): boolean {
  return env.SUPABASE_AUTH_ENABLED === 'true';
}

async function handleRegister(c: any) {
  const body = await c.req.json().catch(() => null) as any;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const businessName = typeof body?.businessName === 'string' ? body.businessName.trim() : '';
  const email = normalizeEmail(body?.email);
  const phone = typeof body?.whatsapp === 'string' ? body.whatsapp.trim() : '';
  const activity = body?.activity;
  if (
    name.length < 2 || name.length > 100 ||
    businessName.length < 2 || businessName.length > 120 ||
    !EMAIL_RE.test(email) || email.length > 254 ||
    (phone.length > 0 && (phone.length < 8 || phone.length > 32)) ||
    !['fabricante', 'negocio'].includes(activity)
  ) {
    return jsonError(c, 400, 'INVALID_REGISTRATION', 'Revisá tu nombre, el nombre del comercio, el correo y el tipo de cuenta.');
  }
  if (!await rateAllowed(c.env, email, 'register')) {
    return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
  }

  const metadata: PendingSignup = {
    full_name: name,
    business_name: businessName,
    activity,
    ...(phone ? { phone } : {}),
  };
  let created: Awaited<ReturnType<typeof createSupabaseAuthUser>>;
  try {
    created = await createSupabaseAuthUser(c.env, email, metadata);
  } catch (error) {
    if (error instanceof SupabaseRequestError && (error.status === 422 || /already|exists/i.test(error.code))) {
      return c.json({ success: true, accountExists: true }, 200, { 'Cache-Control': 'no-store' });
    }
    throw error;
  }

  const key = await pendingSignupKey(email);
  await c.env.KV.put(key, JSON.stringify(metadata), { expirationTtl: SIGNUP_TTL_SECONDS });
  try {
    await requestSupabaseEmailOtp(c.env, email, false);
  } catch {
    await c.env.KV.delete(key);
    await deleteSupabaseAuthUser(c.env, created.id).catch(() => undefined);
    return jsonError(c, 503, 'EMAIL_UNAVAILABLE', 'No pudimos enviar el código de verificación. Intentá más tarde.');
  }
  return c.json({ success: true, pendingVerification: true, message: 'Te enviamos un código de seis dígitos.' }, 202, { 'Cache-Control': 'no-store' });
}

async function handleRequestCode(c: any) {
  const body = await c.req.json().catch(() => null) as any;
  const email = normalizeEmail(body?.email);
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return c.json({ success: true, message: 'Si el correo corresponde a una cuenta, te enviaremos un código.' }, 200, { 'Cache-Control': 'no-store' });
  }
  if (!await rateAllowed(c.env, email, 'request-code')) {
    return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
  }

  const key = await pendingSignupKey(email);
  const pending = asPendingSignup(await c.env.KV.get(key, 'json'));
  try {
    await requestSupabaseEmailOtp(c.env, email, false);
  } catch (error) {
    // Do not reveal whether an email is registered.
    if (!(error instanceof SupabaseRequestError)) throw error;
  }
  return c.json({
    success: true,
    message: 'Si el correo corresponde a una cuenta, te enviamos un código.',
    ...(pending ? { pendingVerification: true } : {}),
  }, 200, { 'Cache-Control': 'no-store' });
}

async function handleVerifyCode(c: any) {
  const body = await c.req.json().catch(() => null) as any;
  const email = normalizeEmail(body?.email);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!EMAIL_RE.test(email) || email.length > 254 || !/^\d{6}$/.test(code)) {
    return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
  }
  if (!await rateAllowed(c.env, email, 'verify-code', 8)) {
    return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
  }

  const key = await pendingSignupKey(email);
  const pending = asPendingSignup(await c.env.KV.get(key, 'json'));
  let session;
  try {
    session = await verifySupabaseEmailOtp(c.env, email, code, pending ? 'signup' : 'email');
  } catch {
    return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
  }

  let activeTenantId: string | undefined;
  if (pending) {
    const userMetadata = session.user.user_metadata || {};
    const displayName = typeof userMetadata.full_name === 'string' ? userMetadata.full_name : pending.full_name;
    const businessName = typeof userMetadata.business_name === 'string' ? userMetadata.business_name : pending.business_name;
    const activity = userMetadata.activity === 'fabricante' ? 'fabricante' : pending.activity;
    activeTenantId = await bootstrapSupabaseInitialTenant(c.env, {
      userId: session.user.id,
      email,
      displayName,
      tenantName: businessName,
      tenantType: activity === 'fabricante' ? 'manufacturer' : 'business',
      phone: pending.phone,
    });
    await c.env.KV.delete(key);
  }

  const identity = await loadIdentity(c.env, session.user.id, activeTenantId);
  if (!identity) return jsonError(c, 403, 'ACCOUNT_UNAVAILABLE', 'La cuenta no tiene un espacio activo. Contactá al administrador.');
  c.header('Set-Cookie', await setSupabaseSessionCookie(c.env, session, identity.activeTenantId));
  return c.json({ user: identity.user, tenant: identity.tenant }, 200, { 'Cache-Control': 'no-store' });
}

async function handleMe(c: any) {
  const resolved = await resolveSupabaseSession(c.req.raw, c.env);
  if (!resolved) {
    c.header('Set-Cookie', clearedSupabaseSessionCookie(c.env));
    return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  }
  const identity = await loadIdentity(c.env, resolved.user.id, resolved.session.activeTenantId);
  if (!identity) {
    c.header('Set-Cookie', clearedSupabaseSessionCookie(c.env));
    return jsonError(c, 401, 'ACCOUNT_UNAVAILABLE', 'La cuenta no tiene un espacio activo.');
  }
  if (resolved.refreshedCookie) c.header('Set-Cookie', resolved.refreshedCookie);
  return c.json({ user: identity.user, tenant: identity.tenant }, 200, { 'Cache-Control': 'no-store' });
}

async function handleLogout(c: any) {
  const resolved = await resolveSupabaseSession(c.req.raw, c.env);
  if (resolved) await signOutSupabaseSession(c.env, resolved.session.accessToken).catch(() => undefined);
  c.header('Set-Cookie', clearedSupabaseSessionCookie(c.env));
  return c.json({ success: true }, 200, { 'Cache-Control': 'no-store' });
}

async function handleTenants(c: any) {
  const resolved = await resolveSupabaseSession(c.req.raw, c.env);
  if (!resolved) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  const identity = await loadIdentity(c.env, resolved.user.id, resolved.session.activeTenantId);
  if (!identity) return jsonError(c, 403, 'ACCOUNT_UNAVAILABLE', 'La cuenta no tiene un espacio activo.');
  if (resolved.refreshedCookie) c.header('Set-Cookie', resolved.refreshedCookie);
  return c.json({ activeTenantId: identity.activeTenantId, tenants: identity.tenants }, 200, { 'Cache-Control': 'no-store' });
}

async function handleSwitchTenant(c: any) {
  const resolved = await resolveSupabaseSession(c.req.raw, c.env);
  if (!resolved) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  const body = await c.req.json().catch(() => null) as any;
  const tenantId = typeof body?.tenantId === 'string' ? body.tenantId : '';
  const identity = await loadIdentity(c.env, resolved.user.id, tenantId);
  if (!identity || identity.activeTenantId !== tenantId) return jsonError(c, 403, 'FORBIDDEN', 'No tenés acceso a ese espacio.');
  c.header('Set-Cookie', await setSupabaseSessionCookie(c.env, {
    access_token: resolved.session.accessToken,
    refresh_token: resolved.session.refreshToken,
    token_type: 'bearer',
    expires_in: Math.max(0, resolved.session.expiresAt - Math.floor(Date.now() / 1000)),
    expires_at: resolved.session.expiresAt,
    user: resolved.user,
  }, tenantId));
  return c.json({ user: identity.user, tenant: identity.tenant }, 200, { 'Cache-Control': 'no-store' });
}

async function handleOnboarded(c: any) {
  const resolved = await resolveSupabaseSession(c.req.raw, c.env);
  if (!resolved) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  if (c.req.param('id') !== resolved.user.id) return jsonError(c, 403, 'FORBIDDEN', 'No podés modificar el estado de configuración de otra persona.');
  await supabaseServiceRest(c.env, `profiles?id=eq.${encodeURIComponent(resolved.user.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ has_seen_onboarding: true, updated_at: new Date().toISOString() }),
  });
  const identity = await loadIdentity(c.env, resolved.user.id, resolved.session.activeTenantId);
  if (!identity) return jsonError(c, 404, 'ACCOUNT_UNAVAILABLE', 'No se encontró la cuenta.');
  if (resolved.refreshedCookie) c.header('Set-Cookie', resolved.refreshedCookie);
  return c.json({ user: identity.user }, 200, { 'Cache-Control': 'no-store' });
}

export function registerSupabaseAuthRoutes<T extends SupabaseAuthEnv>(app: Hono<{ Bindings: T }>) {
  app.use('/api/auth/*', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    const path = new URL(c.req.url).pathname;
    const method = c.req.method;
    if (method === 'POST' && path === '/api/auth/register') return handleRegister(c);
    if (method === 'POST' && path === '/api/auth/request-code') return handleRequestCode(c);
    if (method === 'POST' && path === '/api/auth/verify-code') return handleVerifyCode(c);
    if (method === 'POST' && path === '/api/auth/logout') return handleLogout(c);
    if (method === 'GET' && path === '/api/auth/tenants') return handleTenants(c);
    if (method === 'POST' && path === '/api/auth/active-tenant') return handleSwitchTenant(c);
    return jsonError(c, 503, 'SUPABASE_AUTH_ROUTE_NOT_READY', 'Esta función de autenticación todavía no está habilitada en el nuevo sistema.');
  });

  app.use('/api/me', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method !== 'GET') return next();
    return handleMe(c);
  });

  app.use('/api/users/:id/onboarded', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method !== 'POST') return next();
    return handleOnboarded(c);
  });
}
