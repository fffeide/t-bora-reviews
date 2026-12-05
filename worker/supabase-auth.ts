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
  APP_BASE_URL?: string;
  SUPABASE_AUTH_ENABLED?: string;
}

interface PendingSignup {
  full_name: string;
  business_name: string;
  activity: 'fabricante' | 'negocio';
  phone?: string;
}

interface PendingInvitation {
  token_hash: string;
  user_id: string;
  tenant_id: string;
  role: string;
  otp_type: 'email';
  created_user: boolean;
  business_name?: string;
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

async function pendingInvitationKey(email: string): Promise<string> {
  return `supabase-auth:invitation:${await digest(email)}`;
}

async function loadInvitationByHash(env: SupabaseBindings, tokenHash: string) {
  const rows = await supabaseServiceRest<Array<{
    id: string; tenant_id: string; role: string; expires_at: string; used_at: string | null; revoked_at: string | null;
  }>>(env, `tenant_invitations?select=id,tenant_id,role,expires_at,used_at,revoked_at&token_hash=eq.${tokenHash}&limit=1`);
  const invitation = rows[0];
  if (!invitation || invitation.used_at || invitation.revoked_at || new Date(invitation.expires_at).getTime() <= Date.now()) return null;
  const tenants = await supabaseServiceRest<Array<{ id: string; name: string; type: string; status: string }>>(
    env, `tenants?select=id,name,type,status&id=eq.${encodeURIComponent(invitation.tenant_id)}&limit=1`,
  );
  const tenant = tenants[0];
  if (!tenant || tenant.status !== 'active') return null;
  return { ...invitation, tenant };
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

/** Resolve the active Supabase identity for other server-side feature modules. */
export async function resolveSupabaseRequestIdentity(
  request: Request,
  env: SupabaseSessionBindings,
) {
  const resolved = await resolveSupabaseSession(request, env);
  if (!resolved) return null;
  const identity = await loadIdentity(env, resolved.session.userId, resolved.session.activeTenantId);
  if (!identity) return null;
  return {
    ...identity,
    accessToken: resolved.session.accessToken,
    refreshedCookie: resolved.refreshedCookie,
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
  const invitationToken = typeof body?.invitationToken === 'string' ? body.invitationToken.trim() : '';
  if (invitationToken) {
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const businessName = typeof body?.businessName === 'string' ? body.businessName.trim() : '';
    if (!EMAIL_RE.test(email) || email.length > 254 || name.length < 2 || name.length > 100 ||
        !/^[A-Za-z0-9_-]{40,50}$/.test(invitationToken)) {
      return jsonError(c, 400, 'INVALID_INVITATION_DETAILS', 'Ingresá tu nombre, un correo válido y revisá el enlace.');
    }
    if (!await rateAllowed(c.env, email, 'invitation-code')) {
      return jsonError(c, 429, 'RATE_LIMITED', 'Demasiados intentos. Esperá 15 minutos y volvé a probar.');
    }
    const tokenHash = await digest(invitationToken);
    const invitation = await loadInvitationByHash(c.env, tokenHash);
    if (!invitation) return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
    const manufacturerBusinessInvite = invitation.tenant.type === 'manufacturer' && invitation.role === 'business_owner';
    const allowed = (invitation.tenant.type === 'business' && invitation.role === 'business_staff') ||
      (invitation.tenant.type === 'manufacturer' && ['manufacturer_staff', 'manufacturer_viewer'].includes(invitation.role)) ||
      manufacturerBusinessInvite;
    if (!allowed) return jsonError(c, 409, 'INVITATION_INVALID', 'La invitación no tiene un rol válido para este espacio.');
    if (manufacturerBusinessInvite && (businessName.length < 2 || businessName.length > 120)) {
      return jsonError(c, 400, 'INVALID_INVITATION_DETAILS', 'Ingresá el nombre de tu comercio.');
    }

    const existingProfiles = await supabaseServiceRest<Array<{
      id: string; email: string; email_verified_at: string | null; display_name: string;
    }>>(c.env, `profiles?select=id,email,email_verified_at,display_name&email=eq.${encodeURIComponent(email)}&limit=1`);
    let profile = existingProfiles[0];
    if (profile) {
      if (manufacturerBusinessInvite) {
        const memberships = await supabaseServiceRest<Array<{ tenant_id: string; role: string }>>(
          c.env, `memberships?select=tenant_id,role&user_id=eq.${encodeURIComponent(profile.id)}`,
        );
        const tenantIds = [...new Set(memberships.map((item) => item.tenant_id))];
        const tenantRows = tenantIds.length ? await supabaseServiceRest<Array<{ id: string; type: string }>>(
          c.env, `tenants?select=id,type&id=in.(${tenantIds.map(encodeURIComponent).join(',')})`,
        ) : [];
        const businessIds = new Set(tenantRows.filter((item) => item.type === 'business').map((item) => item.id));
        const hasBusinessOwner = memberships.some((item) => businessIds.has(item.tenant_id) && item.role === 'business_owner');
        const hasBusinessStaff = memberships.some((item) => businessIds.has(item.tenant_id) && item.role === 'business_staff');
        if (hasBusinessStaff && !hasBusinessOwner) {
          return jsonError(c, 403, 'BUSINESS_OWNER_REQUIRED', 'Aceptá el enlace desde la cuenta titular de tu comercio.');
        }
      } else {
        const memberships = await supabaseServiceRest<Array<{ tenant_id: string; role: string }>>(
          c.env, `memberships?select=tenant_id,role&user_id=eq.${encodeURIComponent(profile.id)}&tenant_id=eq.${encodeURIComponent(invitation.tenant_id)}&limit=1`,
        );
        if (memberships.length) return jsonError(c, 409, 'ALREADY_MEMBER', 'Esta cuenta ya tiene acceso a ese espacio.');
      }
    }

    let createdUser = false;
    if (!profile) {
      try {
        const created = await createSupabaseAuthUser(c.env, email, {
          full_name: name,
          business_name: manufacturerBusinessInvite ? businessName : invitation.tenant.name,
          activity: 'negocio',
        });
        createdUser = true;
        profile = { id: created.id, email, email_verified_at: null, display_name: name };
      } catch (error) {
        if (!(error instanceof SupabaseRequestError) || error.status !== 422) throw error;
        const retry = await supabaseServiceRest<Array<{
          id: string; email: string; email_verified_at: string | null; display_name: string;
        }>>(c.env, `profiles?select=id,email,email_verified_at,display_name&email=eq.${encodeURIComponent(email)}&limit=1`);
        profile = retry[0];
        if (!profile) return jsonError(c, 409, 'ACCOUNT_RETRY_REQUIRED', 'Esta cuenta ya existe. Volvé a ingresar con tu correo para continuar.');
      }
    }

    if (!profile) return jsonError(c, 409, 'ACCOUNT_RETRY_REQUIRED', 'No pudimos encontrar tu cuenta. Volvé a solicitar el código.');
    const otpType: 'email' = 'email';
    try {
      await requestSupabaseEmailOtp(c.env, email, false);
    } catch {
      if (createdUser) await deleteSupabaseAuthUser(c.env, profile.id).catch(() => undefined);
      return jsonError(c, 503, 'EMAIL_UNAVAILABLE', 'No pudimos enviar el código. Intentá más tarde.');
    }
    const pending: PendingInvitation = {
      token_hash: tokenHash, user_id: profile.id, tenant_id: invitation.tenant_id,
      role: invitation.role, otp_type: otpType, created_user: createdUser,
      ...(manufacturerBusinessInvite ? { business_name: businessName } : {}),
    };
    await c.env.KV.put(await pendingInvitationKey(email), JSON.stringify(pending), { expirationTtl: AUTH_CODE_TTL_SECONDS });
    return c.json({ success: true, message: 'Te enviamos un código para aceptar la invitación.' }, 200, { 'Cache-Control': 'no-store' });
  }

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

  const invitationToken = typeof body?.invitationToken === 'string' ? body.invitationToken.trim() : '';
  if (invitationToken) {
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(invitationToken)) {
      return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
    }
    const inviteKey = await pendingInvitationKey(email);
    const pendingInvite = await c.env.KV.get(inviteKey, 'json') as PendingInvitation | null;
    const tokenHash = await digest(invitationToken);
    if (!pendingInvite || pendingInvite.token_hash !== tokenHash) {
      return jsonError(c, 400, 'INVITATION_CHALLENGE_MISSING', 'Pedí un código nuevo desde el enlace de invitación.');
    }
    const invitation = await loadInvitationByHash(c.env, tokenHash);
    if (!invitation || invitation.tenant_id !== pendingInvite.tenant_id || invitation.role !== pendingInvite.role) {
      await c.env.KV.delete(inviteKey);
      return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'La invitación ya fue utilizada, venció o fue revocada.');
    }
    let invitationSession;
    try {
      invitationSession = await verifySupabaseEmailOtp(c.env, email, code, pendingInvite.otp_type);
    } catch {
      return jsonError(c, 400, 'INVALID_CODE', 'El código no es válido o venció. Pedí uno nuevo.');
    }
    if (invitationSession.user.id !== pendingInvite.user_id) {
      await signOutSupabaseSession(c.env, invitationSession.access_token).catch(() => undefined);
      return jsonError(c, 403, 'INVITATION_ACCOUNT_MISMATCH', 'El código no corresponde a la cuenta que recibió esta invitación.');
    }
    let acceptedTenantId = '';
    let linkedCartel: { id: string; shortCode: string } | undefined;
    if (pendingInvite.role === 'business_owner') {
      const linked = await supabaseServiceRest<Array<{
        tenant_id: string; cartel_id: string; short_code: string; manufacturer_name: string; business_name: string;
      }>>(c.env, 'rpc/accept_manufacturer_business_invitation', {
        method: 'POST',
        body: JSON.stringify({
          p_token_hash: tokenHash, p_user_id: invitationSession.user.id,
          p_business_name: pendingInvite.business_name || null,
        }),
      });
      if (!linked[0]) {
        await signOutSupabaseSession(c.env, invitationSession.access_token).catch(() => undefined);
        return jsonError(c, 409, 'BUSINESS_ALREADY_LINKED', 'No pudimos vincular este comercio. Puede que ya pertenezca a otro fabricante o que el enlace haya vencido.');
      }
      acceptedTenantId = linked[0].tenant_id;
      linkedCartel = { id: linked[0].cartel_id, shortCode: linked[0].short_code };
    } else {
      const accepted = await supabaseServiceRest<Array<{ tenant_id: string; role: string }>>(
        c.env, 'rpc/accept_tenant_invitation', {
          method: 'POST',
          body: JSON.stringify({ p_token_hash: tokenHash, p_user_id: invitationSession.user.id }),
        },
      );
      if (!accepted[0] || accepted[0].tenant_id !== pendingInvite.tenant_id) {
        await signOutSupabaseSession(c.env, invitationSession.access_token).catch(() => undefined);
        return jsonError(c, 409, 'INVITATION_UNAVAILABLE', 'La invitación venció, ya fue utilizada o no corresponde a esta cuenta.');
      }
      acceptedTenantId = accepted[0].tenant_id;
    }
    const identity = await loadIdentity(c.env, invitationSession.user.id, acceptedTenantId);
    if (!identity) {
      await signOutSupabaseSession(c.env, invitationSession.access_token).catch(() => undefined);
      return jsonError(c, 500, 'INVITATION_ACCEPT_FAILED', 'No pudimos activar tu acceso. Pedí una nueva invitación.');
    }
    await c.env.KV.delete(inviteKey);
    c.header('Set-Cookie', await setSupabaseSessionCookie(c.env, invitationSession, identity.activeTenantId));
    return c.json({
      user: identity.user, tenant: identity.tenant,
      ...(linkedCartel ? { cartel: linkedCartel } : {}),
    }, 200, { 'Cache-Control': 'no-store' });
  }

  const key = await pendingSignupKey(email);
  const pending = asPendingSignup(await c.env.KV.get(key, 'json'));
  let session;
  try {
    session = await verifySupabaseEmailOtp(c.env, email, code, 'email');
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


export async function resolveSupabaseRouteActor(c: any) {
  if (!enabled(c.env)) return null;
  const resolved = await resolveSupabaseSession(c.req.raw, c.env);
  if (!resolved) return null;
  const identity = await loadIdentity(c.env, resolved.user.id, resolved.session.activeTenantId);
  if (!identity) return null;
  if (resolved.refreshedCookie) c.header('Set-Cookie', resolved.refreshedCookie);
  return { resolved, identity };
}

async function resolveInvitationActor(c: any) {
  return resolveSupabaseRouteActor(c);
}

function makeInvitationToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function hashInvitationToken(token: string): Promise<string> {
  return digest(token);
}

async function handleInvitationPreview(c: any) {
  const token = new URL(c.req.url).pathname.split('/').pop() || '';
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
  const rows = await supabaseServiceRest<any[]>(c.env,
    `tenant_invitations?select=id,tenant_id,role,expires_at,used_at,revoked_at&token_hash=eq.${await hashInvitationToken(token)}&limit=1`);
  const invitation = rows[0];
  if (!invitation || invitation.used_at || invitation.revoked_at || new Date(invitation.expires_at).getTime() <= Date.now()) {
    return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
  }
  const tenants = await supabaseServiceRest<TenantRow[]>(c.env,
    `tenants?select=id,name,type,status&id=eq.${encodeURIComponent(invitation.tenant_id)}&limit=1`);
  const tenant = tenants[0];
  if (!tenant || tenant.status !== 'active') return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
  return c.json({
    valid: true, tenantName: tenant.name, tenantType: tenant.type, role: invitation.role,
    roleLabel: invitation.role === 'business_owner' && tenant.type === 'manufacturer' ? `Alta de comercio asociado a ${tenant.name}`
      : invitation.role === 'manufacturer_staff' ? 'Administrador del taller'
      : invitation.role === 'manufacturer_viewer' ? 'Lector del taller' : 'Colaborador del comercio',
    expiresAt: invitation.expires_at,
  }, 200, { 'Cache-Control': 'no-store' });
}

async function handleInvitationAccept(c: any) {
  const actor = await resolveInvitationActor(c);
  if (!actor) return jsonError(c, 401, 'UNAUTHENTICATED', 'Ingresá para aceptar esta invitación.');
  const pathParts = new URL(c.req.url).pathname.split('/').filter(Boolean);
  const token = pathParts[pathParts.length - 1] === 'accept' ? pathParts[pathParts.length - 2] || '' : pathParts[pathParts.length - 1] || '';
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'La invitación no existe o venció.');
  const result = await supabaseServiceRest<Array<{ tenant_id: string; role: string }>>(c.env,
    'rpc/accept_tenant_invitation', {
      method: 'POST',
      body: JSON.stringify({ p_token_hash: await hashInvitationToken(token), p_user_id: actor.resolved.user.id }),
    });
  const accepted = result[0];
  if (!accepted) return jsonError(c, 409, 'INVITATION_UNAVAILABLE', 'La invitación venció, ya fue utilizada o no corresponde a tu cuenta.');
  const identity = await loadIdentity(c.env, actor.resolved.user.id, accepted.tenant_id);
  if (!identity || identity.activeTenantId !== accepted.tenant_id) {
    return jsonError(c, 500, 'INVITATION_ACCEPT_FAILED', 'No pudimos activar tu acceso. Pedí una nueva invitación.');
  }
  c.header('Set-Cookie', await setSupabaseSessionCookie(c.env, {
    access_token: actor.resolved.session.accessToken,
    refresh_token: actor.resolved.session.refreshToken,
    token_type: 'bearer',
    expires_in: Math.max(0, actor.resolved.session.expiresAt - Math.floor(Date.now() / 1000)),
    expires_at: actor.resolved.session.expiresAt,
    user: actor.resolved.user,
  }, accepted.tenant_id));
  return c.json({ ...identity, user: identity.user, tenant: identity.tenant }, 200, { 'Cache-Control': 'no-store' });
}

async function handleAcceptManufacturerBusinessInvitation(c: any) {
  const actor = await resolveInvitationActor(c);
  if (!actor) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  if (actor.identity.tenant.type !== 'business' || actor.identity.user.role !== 'business_owner') {
    return jsonError(c, 403, 'BUSINESS_OWNER_REQUIRED', 'Aceptá el enlace desde la cuenta titular de tu comercio.');
  }
  const parts = new URL(c.req.url).pathname.split('/').filter(Boolean);
  const token = parts[parts.length - 1] === 'accept' ? parts[parts.length - 2] || '' : '';
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
    return jsonError(c, 404, 'INVITATION_NOT_FOUND', 'Esta invitación no existe o venció.');
  }
  const linked = await supabaseServiceRest<Array<{
    tenant_id: string; cartel_id: string; short_code: string; manufacturer_name: string;
  }>>(c.env, 'rpc/accept_manufacturer_business_invitation', {
    method: 'POST',
    body: JSON.stringify({ p_token_hash: await digest(token), p_user_id: actor.resolved.user.id, p_business_name: null }),
  });
  const result = linked[0];
  if (!result) return jsonError(c, 409, 'BUSINESS_ALREADY_LINKED', 'No pudimos vincular este comercio. Puede que ya pertenezca a otro fabricante o que el enlace haya vencido.');
  const identity = await loadIdentity(c.env, actor.resolved.user.id, result.tenant_id);
  if (!identity) return jsonError(c, 500, 'INVITATION_ACCEPT_FAILED', 'No pudimos activar el acceso al comercio.');
  const rows = await supabaseServiceRest<Array<{
    id: string; tenant_id: string; business_id: string; manufacturer_id: string | null;
    short_code: string; name: string; location_description: string | null; target_url: string;
    status: string; nfc_enabled: boolean; qr_enabled: boolean; created_at: string;
  }>>(c.env, `cartels?select=id,tenant_id,business_id,manufacturer_id,short_code,name,location_description,target_url,status,nfc_enabled,qr_enabled,created_at&id=eq.${encodeURIComponent(result.cartel_id)}&limit=1`);
  const row = rows[0];
  if (!row) return jsonError(c, 500, 'CARTEL_NOT_FOUND', 'El cartel se creó, pero no pudimos recuperar sus datos.');
  c.header('Set-Cookie', await setSupabaseSessionCookie(c.env, {
    access_token: actor.resolved.session.accessToken,
    refresh_token: actor.resolved.session.refreshToken,
    token_type: 'bearer',
    expires_in: Math.max(0, actor.resolved.session.expiresAt - Math.floor(Date.now() / 1000)),
    expires_at: actor.resolved.session.expiresAt,
    user: actor.resolved.user,
  }, result.tenant_id));
  return c.json({
    success: true,
    manufacturerName: result.manufacturer_name,
    user: identity.user,
    tenant: identity.tenant,
    cartel: {
      id: row.id, tenantId: row.tenant_id, businessId: row.business_id, manufacturerId: row.manufacturer_id || undefined,
      shortCode: row.short_code, name: row.name, locationDescription: row.location_description || '',
      targetUrl: row.target_url, status: row.status, nfcEnabled: row.nfc_enabled, qrEnabled: row.qr_enabled,
      createdAt: row.created_at,
    },
  }, 200, { 'Cache-Control': 'no-store' });
}

async function handleCreateTenantInvitation(c: any, kind: 'business' | 'manufacturer') {
  const actor = await resolveInvitationActor(c);
  if (!actor) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  const role = actor.identity.user.role;
  const tenantType = actor.identity.tenant.type;
  const allowed = kind === 'business'
    ? tenantType === 'business' && role === 'business_owner' ? ['business_staff'] : []
    : tenantType === 'manufacturer' && role === 'manufacturer_admin' ? ['manufacturer_staff', 'manufacturer_viewer'] : [];
  if (!allowed.length) return jsonError(c, 403, 'FORBIDDEN', 'No tenés permisos para administrar invitaciones de este espacio.');
  const body = await c.req.json().catch(() => null) as any;
  const expiresInHours = Number(body?.expiresInHours);
  const invitationRole = kind === 'business' ? 'business_staff' : body?.role;
  if (!allowed.includes(invitationRole) || ![0.25, 1, 24, 72, 168].includes(expiresInHours)) {
    return jsonError(c, 400, 'INVALID_INVITATION', 'Elegí un rol y un vencimiento válidos.');
  }
  const token = makeInvitationToken();
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString();
  await supabaseServiceRest(c.env, 'tenant_invitations', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      id, tenant_id: actor.identity.activeTenantId, created_by_user_id: actor.resolved.user.id,
      role: invitationRole, token_hash: await hashInvitationToken(token), expires_at: expiresAt,
    }),
  });
  const baseUrl = (c.env.APP_BASE_URL || 'https://reviews.tabora.ar').replace(/\/$/, '');
  return c.json({
    success: true, inviteUrl: `${baseUrl}/invitacion/${token}`, expiresAt,
    role: invitationRole,
  }, 201, { 'Cache-Control': 'no-store' });
}

async function handleListTenantInvitations(c: any, kind: 'business' | 'manufacturer') {
  const actor = await resolveInvitationActor(c);
  if (!actor) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  const allowed = kind === 'business'
    ? actor.identity.tenant.type === 'business' && actor.identity.user.role === 'business_owner'
    : actor.identity.tenant.type === 'manufacturer' && actor.identity.user.role === 'manufacturer_admin';
  if (!allowed) return jsonError(c, 403, 'FORBIDDEN', 'No tenés permisos para consultar estas invitaciones.');
  const roles = kind === 'business' ? 'business_staff' : 'manufacturer_staff,manufacturer_viewer';
  const rows = await supabaseServiceRest<any[]>(c.env,
    `tenant_invitations?select=id,role,expires_at,created_at&tenant_id=eq.${encodeURIComponent(actor.identity.activeTenantId)}&role=in.(${roles})&used_at=is.null&revoked_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=created_at.desc&limit=50`);
  return c.json(rows.map((row) => ({
    id: row.id,
    role: kind === 'business' ? 'staff' : row.role === 'manufacturer_staff' ? 'admin' : 'viewer',
    expiresAt: row.expires_at, createdAt: row.created_at,
  })), 200, { 'Cache-Control': 'no-store' });
}

async function handleCreateManufacturerBusinessInvitation(c: any) {
  const actor = await resolveInvitationActor(c);
  if (!actor) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  if (actor.identity.tenant.type !== 'manufacturer' || !['manufacturer_admin', 'manufacturer_staff'].includes(actor.identity.user.role)) {
    return jsonError(c, 403, 'FORBIDDEN', 'Solo el titular del fabricante puede crear enlaces para nuevos comercios.');
  }
  const token = makeInvitationToken();
  const invitationId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await supabaseServiceRest(c.env, 'tenant_invitations', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      id: invitationId, tenant_id: actor.identity.activeTenantId,
      created_by_user_id: actor.resolved.user.id, role: 'business_owner',
      token_hash: await hashInvitationToken(token), expires_at: expiresAt,
    }),
  });
  const baseUrl = (c.env.APP_BASE_URL || 'https://reviews.tabora.ar').replace(/\/$/, '');
  return c.json({
    success: true, invitationId, inviteUrl: `${baseUrl}/invitacion/${token}`,
    expiresAt, role: 'business_owner',
  }, 201, { 'Cache-Control': 'no-store' });
}

async function handleRevokeTenantInvitation(c: any, kind: 'business' | 'manufacturer') {
  const actor = await resolveInvitationActor(c);
  if (!actor) return jsonError(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  const allowed = kind === 'business'
    ? actor.identity.tenant.type === 'business' && actor.identity.user.role === 'business_owner'
    : actor.identity.tenant.type === 'manufacturer' && actor.identity.user.role === 'manufacturer_admin';
  if (!allowed) return jsonError(c, 403, 'FORBIDDEN', 'No tenés permisos para revocar estas invitaciones.');
  const id = c.req.param('id');
  const rows = await supabaseServiceRest<any[]>(c.env,
    `tenant_invitations?id=eq.${encodeURIComponent(id)}&tenant_id=eq.${encodeURIComponent(actor.identity.activeTenantId)}&used_at=is.null&revoked_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ revoked_at: new Date().toISOString() }),
    });
  if (!rows.length) return jsonError(c, 404, 'NOT_FOUND', 'La invitación no existe, venció o ya fue utilizada.');
  return c.json({ success: true }, 200, { 'Cache-Control': 'no-store' });
}

export function registerSupabaseAuthRoutes<T extends SupabaseAuthEnv>(app: Hono<{ Bindings: T }>) {
  app.use('/api/manufacturer/business-invitations', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'POST') return handleCreateManufacturerBusinessInvitation(c);
    return jsonError(c, 503, 'SUPABASE_AUTH_ROUTE_NOT_READY', 'Esta función todavía no está habilitada.');
  });
  app.use('/api/manufacturer/business-invitations/*', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'POST' && new URL(c.req.url).pathname.endsWith('/accept')) {
      return handleAcceptManufacturerBusinessInvitation(c);
    }
    return jsonError(c, 503, 'SUPABASE_AUTH_ROUTE_NOT_READY', 'Esta función todavía no está habilitada.');
  });

  app.use('/api/auth/invitations/*', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET') return handleInvitationPreview(c);
    if (c.req.method === 'POST' && new URL(c.req.url).pathname.endsWith('/accept')) return handleInvitationAccept(c);
    return jsonError(c, 503, 'SUPABASE_AUTH_ROUTE_NOT_READY', 'Esta función todavía no está habilitada.');
  });

  app.use('/api/business/users/invitations', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'POST') return handleCreateTenantInvitation(c, 'business');
    if (c.req.method === 'GET') return handleListTenantInvitations(c, 'business');
    return next();
  });
  app.use('/api/business/users/invitations/:id', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'DELETE') return handleRevokeTenantInvitation(c, 'business');
    return next();
  });
  app.use('/api/manufacturer/users/invitations', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'POST') return handleCreateTenantInvitation(c, 'manufacturer');
    if (c.req.method === 'GET') return handleListTenantInvitations(c, 'manufacturer');
    return next();
  });
  app.use('/api/manufacturer/users/invitations/:id', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'DELETE') return handleRevokeTenantInvitation(c, 'manufacturer');
    return next();
  });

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
