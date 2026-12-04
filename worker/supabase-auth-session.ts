/**
 * Encrypted, HttpOnly Supabase session cookie for Cloudflare Workers.
 *
 * Supabase access and refresh tokens never enter browser JavaScript or localStorage.
 * The cookie is authenticated with AES-GCM; the encryption secret must be a Worker
 * secret named SUPABASE_SESSION_SECRET and must never be committed to the repository.
 */
import {
  getSupabaseAuthUser,
  refreshSupabaseSession,
  type SupabaseAuthSession,
  type SupabaseBindings,
} from './supabase';

export interface SupabaseSessionBindings extends SupabaseBindings {
  SUPABASE_SESSION_SECRET?: string;
  COOKIE_INSECURE?: string;
  SUPABASE_COOKIE_DOMAIN?: string;
}

export interface StoredSupabaseSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
  activeTenantId?: string;
}

const COOKIE_NAME = 'tabora_session';
const SESSION_MAX_AGE = 60 * 60 * 24 * 14;
const REFRESH_WINDOW_SECONDS = 60;

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function base64UrlDecode(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('INVALID_SESSION_COOKIE');
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function sessionKey(env: SupabaseSessionBindings): Promise<CryptoKey> {
  const secret = env.SUPABASE_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error('SUPABASE_SESSION_SECRET_NOT_CONFIGURED');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function sealSupabaseSession(
  env: SupabaseSessionBindings,
  session: StoredSupabaseSession,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(session));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sessionKey(env), plaintext);
  return `${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(ciphertext))}`;
}

export async function unsealSupabaseSession(
  env: SupabaseSessionBindings,
  value: string,
): Promise<StoredSupabaseSession | null> {
  try {
    if (value.length > 8192) return null;
    const [encodedIv, encodedCiphertext, extra] = value.split('.');
    if (!encodedIv || !encodedCiphertext || extra !== undefined) return null;
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(base64UrlDecode(encodedIv)) },
      await sessionKey(env),
      toArrayBuffer(base64UrlDecode(encodedCiphertext)),
    );
    const parsed = JSON.parse(new TextDecoder().decode(plaintext)) as Partial<StoredSupabaseSession>;
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.refreshToken !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      !Number.isFinite(parsed.expiresAt) ||
      typeof parsed.userId !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(parsed.userId) ||
      (parsed.activeTenantId !== undefined && typeof parsed.activeTenantId !== 'string')
    ) return null;
    return parsed as StoredSupabaseSession;
  } catch {
    return null;
  }
}

function cookieOptions(env: SupabaseSessionBindings, maxAge: number): string {
  const local = env.COOKIE_INSECURE === '1';
  const configuredDomain = env.SUPABASE_COOKIE_DOMAIN?.trim();
  const domain = !local && configuredDomain && /^\\.?[a-z0-9.-]+$/i.test(configuredDomain) ? `Domain=${configuredDomain}; ` : '';
  const secure = local ? '' : 'Secure; ';
  return `${domain}Path=/; Max-Age=${maxAge}; HttpOnly; ${secure}SameSite=Lax`;
}

export async function setSupabaseSessionCookie(
  env: SupabaseSessionBindings,
  session: SupabaseAuthSession,
  activeTenantId?: string,
): Promise<string> {
  const stored: StoredSupabaseSession = {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
    userId: session.user.id,
    ...(activeTenantId ? { activeTenantId } : {}),
  };
  const value = await sealSupabaseSession(env, stored);
  return `${COOKIE_NAME}=${encodeURIComponent(value)}; ${cookieOptions(env, SESSION_MAX_AGE)}`;
}

export function clearedSupabaseSessionCookie(env: SupabaseSessionBindings): string {
  return `${COOKIE_NAME}=; ${cookieOptions(env, 0)}`;
}

function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get('Cookie') || '';
  const part = raw.split(';').map((item) => item.trim()).find((item) => item.startsWith(name + '='));
  if (!part) return null;
  try {
    return decodeURIComponent(part.slice(name.length + 1));
  } catch {
    return null;
  }
}

export interface ResolvedSupabaseSession {
  session: StoredSupabaseSession;
  user: SupabaseAuthSession['user'];
  refreshedCookie?: string;
}

/**
 * Decrypt and validate the cookie against Supabase Auth. Refreshes before expiry
 * and returns a replacement Set-Cookie value when Supabase rotates refresh tokens.
 */
export async function resolveSupabaseSession(
  request: Request,
  env: SupabaseSessionBindings,
): Promise<ResolvedSupabaseSession | null> {
  const cookie = readCookie(request, COOKIE_NAME);
  if (!cookie) return null;
  let session = await unsealSupabaseSession(env, cookie);
  if (!session) return null;

  let refreshedCookie: string | undefined;
  if (session.expiresAt <= Math.floor(Date.now() / 1000) + REFRESH_WINDOW_SECONDS) {
    try {
      const refreshed = await refreshSupabaseSession(env, session.refreshToken);
      if (refreshed.user.id !== session.userId) return null;
      session = {
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token,
        expiresAt: refreshed.expires_at ?? Math.floor(Date.now() / 1000) + refreshed.expires_in,
        userId: refreshed.user.id,
        ...(session.activeTenantId ? { activeTenantId: session.activeTenantId } : {}),
      };
      refreshedCookie = await sealSupabaseSession(env, session);
      refreshedCookie = `${COOKIE_NAME}=${encodeURIComponent(refreshedCookie)}; ${cookieOptions(env, SESSION_MAX_AGE)}`;
    } catch {
      return null;
    }
  }

  try {
    const user = await getSupabaseAuthUser(env, session.accessToken);
    if (user.id !== session.userId || !user.email) return null;
    return { session, user, ...(refreshedCookie ? { refreshedCookie } : {}) };
  } catch {
    return null;
  }
}
