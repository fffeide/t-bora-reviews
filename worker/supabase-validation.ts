// Shared input validation for the Supabase-backed routes.

// IDs and short codes travel inside PostgREST filters (including or=(...)), so only
// accept the characters our generators produce: UUIDs, short codes and "old-" archives.
const RESOURCE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validResourceId(value: string): boolean {
  return RESOURCE_ID_RE.test(value);
}

export function validUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function validGoogleDestination(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    const path = url.pathname.toLowerCase();
    if (host === 'maps.app.goo.gl' || host === 'g.page') return true;
    if (host === 'search.google.com') return path.startsWith('/local/writereview');
    if (host === 'maps.google.com' || host === 'maps.google.com.ar') return true;
    return ['google.com', 'google.com.ar', 'www.google.com', 'www.google.com.ar'].includes(host)
      && (path === '/maps' || path.startsWith('/maps/'));
  } catch {
    return false;
  }
}
