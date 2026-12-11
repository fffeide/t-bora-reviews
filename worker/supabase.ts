/**
 * Server-side Supabase REST/Auth adapter for the Cloudflare Worker.
 * Keep SUPABASE_SERVICE_ROLE_KEY in Worker secrets only. User data calls
 * should use the caller's access token so PostgreSQL RLS remains effective.
 */
export interface SupabaseBindings {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export type SupabaseOtpType = 'email' | 'signup' | 'invite' | 'magiclink' | 'recovery';

export interface SupabaseAuthSession {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  expires_at?: number;
  user: {
    id: string;
    email?: string;
    email_confirmed_at?: string | null;
    user_metadata?: Record<string, unknown>;
  };
}

export class SupabaseRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(`SUPABASE_HTTP_${status}:${code}`);
    this.name = 'SupabaseRequestError';
    this.status = status;
    this.code = code;
  }
}

function config(env: SupabaseBindings, keyKind: 'anon' | 'service') {
  const rawUrl = env.SUPABASE_URL?.trim();
  const key = keyKind === 'anon' ? env.SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_ROLE_KEY;
  if (!rawUrl || !key) throw new Error('SUPABASE_NOT_CONFIGURED');
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('SUPABASE_URL_MUST_USE_HTTPS');
  }
  return { baseUrl: url.origin, key };
}

async function request(
  env: SupabaseBindings,
  keyKind: 'anon' | 'service',
  endpoint: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<Response> {
  const { baseUrl, key } = config(env, keyKind);
  const url = new URL(endpoint.replace(/^\/+/, ''), `${baseUrl}/`);
  if (url.origin !== baseUrl) throw new Error('SUPABASE_ENDPOINT_ORIGIN_INVALID');

  const headers = new Headers(init.headers);
  headers.set('apikey', key);
  headers.set('Authorization', `Bearer ${accessToken || key}`);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  return fetch(url.toString(), { ...init, headers });
}

async function jsonOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let code = 'UNKNOWN';
    try {
      const body = await response.clone().json() as Record<string, unknown>;
      const candidate = body.error_code ?? body.code ?? body.error;
      if (typeof candidate === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(candidate)) code = candidate;
    } catch {
      // Do not include response bodies, tokens, or user data in thrown errors.
    }
    throw new SupabaseRequestError(response.status, code);
  }
  if (response.status === 204) return undefined as T;
  // PostgREST answers 201 with an empty body for Prefer: return=minimal.
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export interface SupabaseSignupMetadata {
  full_name: string;
  business_name: string;
  activity: 'fabricante' | 'negocio';
  phone?: string;
}

export interface SupabaseCreatedAuthUser {
  id: string;
  email: string;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
}

/** Create an unverified Auth user server-side before sending its first OTP. */
export async function createSupabaseAuthUser(
  env: SupabaseBindings,
  email: string,
  metadata: SupabaseSignupMetadata,
): Promise<SupabaseCreatedAuthUser> {
  const response = await request(env, 'service', 'auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      email_confirm: false,
      user_metadata: metadata,
    }),
  });
  return jsonOrThrow<SupabaseCreatedAuthUser>(response);
}

/** Atomically create the first business/manufacturer tenant after email verification. */
export async function bootstrapSupabaseInitialTenant(
  env: SupabaseBindings,
  details: {
    userId: string;
    email: string;
    displayName: string;
    tenantName: string;
    tenantType: 'business' | 'manufacturer';
    phone?: string;
  },
): Promise<string> {
  return supabaseServiceRest<string>(env, 'rpc/bootstrap_initial_tenant', {
    method: 'POST',
    body: JSON.stringify({
      p_user_id: details.userId,
      p_email: details.email.trim().toLowerCase(),
      p_display_name: details.displayName.trim(),
      p_tenant_name: details.tenantName.trim(),
      p_tenant_type: details.tenantType,
      p_phone: details.phone?.trim() || null,
    }),
  });
}

/** Ask Supabase Auth to send its configured email OTP template through SMTP. */
export async function requestSupabaseEmailOtp(
  env: SupabaseBindings,
  email: string,
  createUser: boolean,
): Promise<void> {
  const response = await request(env, 'anon', 'auth/v1/otp', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), create_user: createUser }),
  });
  await jsonOrThrow<unknown>(response);
}

/** Verify a one-time email code and receive the Supabase access/refresh token pair. */
export async function verifySupabaseEmailOtp(
  env: SupabaseBindings,
  email: string,
  token: string,
  type: SupabaseOtpType = 'email',
): Promise<SupabaseAuthSession> {
  const response = await request(env, 'anon', 'auth/v1/verify', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), token, type }),
  });
  return jsonOrThrow<SupabaseAuthSession>(response);
}

/** Rotate a refresh token. Callers must persist both returned tokens atomically. */
export async function refreshSupabaseSession(
  env: SupabaseBindings,
  refreshToken: string,
): Promise<SupabaseAuthSession> {
  const response = await request(env, 'anon', 'auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  return jsonOrThrow<SupabaseAuthSession>(response);
}

/** Revoke the current Supabase session server-side. */
export async function signOutSupabaseSession(env: SupabaseBindings, accessToken: string): Promise<void> {
  const response = await request(env, 'anon', 'auth/v1/logout', { method: 'POST' }, accessToken);
  await jsonOrThrow<unknown>(response);
}

/** Delete an unverified account when the first OTP email could not be sent. */
export async function deleteSupabaseAuthUser(env: SupabaseBindings, userId: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('INVALID_AUTH_USER_ID');
  const response = await request(env, 'service', `auth/v1/admin/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
  await jsonOrThrow<unknown>(response);
}

/** Resolve and validate a user's access token against Supabase Auth. */
export async function getSupabaseAuthUser(
  env: SupabaseBindings,
  accessToken: string,
): Promise<SupabaseAuthSession['user']> {
  const response = await request(env, 'anon', 'auth/v1/user', { method: 'GET' }, accessToken);
  return jsonOrThrow<SupabaseAuthSession['user']>(response);
}

/** Call PostgREST as the signed-in user; database grants and RLS remain in force. */
export async function supabaseUserRest<T>(
  env: SupabaseBindings,
  accessToken: string,
  resource: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await request(env, 'anon', `rest/v1/${resource.replace(/^\/+/, '')}`, init, accessToken);
  return jsonOrThrow<T>(response);
}

/** Server-only PostgREST call. Authorization must be checked in Worker code first. */
export async function supabaseServiceRest<T>(
  env: SupabaseBindings,
  resource: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await request(env, 'service', `rest/v1/${resource.replace(/^\/+/, '')}`, init);
  return jsonOrThrow<T>(response);
}
