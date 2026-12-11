// Supabase handlers for the business profile, the manufacturer brand, the
// manufacturer's business network (list, detail, risk alerts) and the
// manufacturer team list. Tenant and role always come from the session; the
// browser never chooses which tenant is read or written.
import type { Hono } from 'hono';
import { SupabaseRequestError, supabaseServiceRest, type SupabaseBindings } from './supabase';
import { resolveSupabaseRouteActor } from './supabase-auth';
import { validGoogleDestination, validResourceId, validUuid } from './supabase-validation';

interface NetworkEnv extends SupabaseBindings {
  SUPABASE_AUTH_ENABLED?: string;
  SUPABASE_REVIEWS_ENABLED?: string;
}

interface TenantRow {
  id: string;
  type: string;
  name: string;
  slug: string;
  contact_email: string;
  phone: string | null;
  status: string;
  plan?: string | null;
  review_url?: string | null;
  brand_color?: string | null;
  brand_logo?: string | null;
  manufacturer_id?: string | null;
  address?: string | null;
  category?: string | null;
  city?: string | null;
  website?: string | null;
  created_at?: string;
}

interface OverviewRow {
  id: string;
  name: string;
  slug: string;
  contact_email: string;
  phone: string | null;
  status: string;
  plan: string | null;
  created_at: string;
  carteles_count: number;
  last_scan_at: string | null;
  dismissed_at: string | null;
}

const RISK_DAYS = 14;
const NO_STORE = { 'Cache-Control': 'no-store' };

function error(c: any, status: number, code: string, message: string) {
  return c.json({ error: { code, message } }, status, NO_STORE);
}

function enabled(env: NetworkEnv): boolean {
  return env.SUPABASE_REVIEWS_ENABLED === 'true';
}

async function requireActor(c: any): Promise<{ actor: any; response: Response | null }> {
  if (c.env.SUPABASE_AUTH_ENABLED !== 'true') {
    return { actor: null, response: error(c, 503, 'SUPABASE_AUTH_NOT_ENABLED', 'La autenticación nueva todavía no está habilitada.') };
  }
  const actor = await resolveSupabaseRouteActor(c);
  if (!actor) return { actor: null, response: error(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.') };
  return { actor, response: null };
}

function role(actor: any): string {
  return actor.identity.user.role;
}

function isManufacturer(actor: any, roles: string[]): boolean {
  return actor.identity.tenant.type === 'manufacturer' && roles.includes(role(actor));
}

const MANUFACTURER_READERS = ['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'];
const MANUFACTURER_WRITERS = ['manufacturer_admin', 'manufacturer_staff'];

function optionalText(value: unknown, fallback: string | null | undefined): string | null {
  if (value === undefined) return fallback ?? '';
  return typeof value === 'string' ? value.trim() : null;
}

function mapBusiness(row: TenantRow | OverviewRow, extra: Record<string, unknown> = {}) {
  return {
    id: row.id, type: 'business', name: row.name, slug: row.slug,
    contactEmail: row.contact_email, phone: row.phone || '',
    status: row.status, isPaused: row.status !== 'active',
    createdAt: row.created_at, isDemo: false,
    ...extra,
  };
}

async function loadOverview(env: NetworkEnv, manufacturerId: string): Promise<OverviewRow[]> {
  return supabaseServiceRest<OverviewRow[]>(env, 'rpc/manufacturer_business_overview', {
    method: 'POST', body: JSON.stringify({ p_manufacturer_id: manufacturerId }),
  });
}

// PATCH /api/business/profile/:id — business owner only, own tenant only.
async function handleBusinessProfile(c: any) {
  if (c.req.method !== 'PATCH') return error(c, 405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (actor.identity.tenant.type !== 'business' || role(actor) !== 'business_owner') {
    return error(c, 403, 'FORBIDDEN', 'Solo el titular puede editar los datos del comercio.');
  }
  const id = decodeURIComponent(new URL(c.req.url).pathname.split('/').filter(Boolean)[3] || '');
  if (id !== actor.identity.activeTenantId) {
    return error(c, 403, 'TENANT_MISMATCH', 'No podés editar otro comercio desde esta sesión.');
  }
  const body = await c.req.json().catch(() => null) as any;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return error(c, 400, 'INVALID_PROFILE', 'Los datos enviados no son válidos.');
  }
  const rows = await supabaseServiceRest<TenantRow[]>(c.env,
    'tenants?select=*&type=eq.business&status=eq.active&id=eq.' + encodeURIComponent(id) + '&limit=1');
  const current = rows[0];
  if (!current) return error(c, 404, 'NOT_FOUND', 'No encontramos el comercio.');

  const name = optionalText(body.name, current.name);
  const phone = optionalText(body.phone, current.phone);
  const address = optionalText(body.address, current.address);
  const category = optionalText(body.category, current.category);
  const city = optionalText(body.city, current.city);
  const website = optionalText(body.website, current.website);
  const reviewUrl = optionalText(body.reviewUrl, current.review_url);
  if (name === null || phone === null || address === null || category === null || city === null
    || website === null || reviewUrl === null
    || name.length < 2 || name.length > 120 || phone.length > 32 || (phone && phone.length < 8)
    || address.length > 240 || category.length > 80 || city.length > 120 || website.length > 240) {
    return error(c, 400, 'INVALID_PROFILE', 'Revisá el nombre, teléfono, dirección, rubro y ciudad. Hay campos demasiado largos o incompletos.');
  }
  if (website) {
    try {
      const parsed = new URL(website);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('invalid');
    } catch {
      return error(c, 400, 'INVALID_WEBSITE', 'El sitio web debe ser una URL HTTPS válida.');
    }
  }
  if (reviewUrl && !validGoogleDestination(reviewUrl)) {
    return error(c, 400, 'INVALID_REVIEW_URL', 'Pegá un enlace HTTPS válido de Google Maps o Google Reseñas.');
  }

  let updated: TenantRow;
  try {
    updated = await supabaseServiceRest<TenantRow>(c.env, 'rpc/update_business_profile', {
      method: 'POST',
      body: JSON.stringify({
        p_business_id: id, p_name: name, p_phone: phone, p_address: address,
        p_category: category, p_city: city, p_website: website, p_review_url: reviewUrl,
        p_sync_cartels: body.reviewUrl !== undefined && Boolean(reviewUrl),
      }),
    });
  } catch (err) {
    if (err instanceof SupabaseRequestError && err.code === 'P0002') return error(c, 404, 'NOT_FOUND', 'No encontramos el comercio.');
    throw err;
  }
  return c.json({
    id: updated.id, type: 'business', name: updated.name, slug: updated.slug,
    contactEmail: updated.contact_email, phone: updated.phone || '',
    address: updated.address || undefined, category: updated.category || undefined,
    city: updated.city || undefined, website: updated.website || undefined,
    manufacturerId: updated.manufacturer_id || undefined,
    reviewUrl: updated.review_url || undefined, brandColor: updated.brand_color || undefined,
    brandLogo: updated.brand_logo || undefined, status: updated.status,
  }, 200, NO_STORE);
}

// PATCH /api/manufacturer/brand — manufacturer admin only.
async function handleManufacturerBrand(c: any) {
  if (c.req.method !== 'PATCH') return error(c, 405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!isManufacturer(actor, ['manufacturer_admin'])) {
    return error(c, 403, 'FORBIDDEN', 'Solo el titular del taller puede editar su identidad.');
  }
  const body = await c.req.json().catch(() => null) as any;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return error(c, 400, 'INVALID_BRAND', 'Los datos de marca no son válidos.');
  }
  const tenantId = actor.identity.activeTenantId;
  const rows = await supabaseServiceRest<TenantRow[]>(c.env,
    'tenants?select=*&type=eq.manufacturer&id=eq.' + encodeURIComponent(tenantId) + '&limit=1');
  const current = rows[0];
  if (!current) return error(c, 404, 'NOT_FOUND', 'No encontramos el taller.');
  const name = body.name === undefined ? current.name : (typeof body.name === 'string' ? body.name.trim() : '');
  const color = body.brandColor === undefined ? (current.brand_color || '#bec8ff') : body.brandColor;
  const logo = body.brandLogo === undefined ? (current.brand_logo || '') : body.brandLogo;
  if (name.length < 2 || name.length > 120 || typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)
    || typeof logo !== 'string' || logo.length > 300000
    || (logo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(logo))) {
    return error(c, 400, 'INVALID_BRAND', 'Revisá el nombre, el color y el archivo de imagen (PNG, JPG o WebP de hasta 200 KB).');
  }
  const updated = await supabaseServiceRest<TenantRow[]>(c.env,
    'tenants?type=eq.manufacturer&id=eq.' + encodeURIComponent(tenantId) + '&select=*', {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ name, brand_color: color, brand_logo: logo || null, updated_at: new Date().toISOString() }),
    });
  const row = updated[0];
  if (!row) return error(c, 404, 'NOT_FOUND', 'No encontramos el taller.');
  return c.json({
    id: row.id, type: 'manufacturer', name: row.name, slug: row.slug,
    contactEmail: row.contact_email, phone: row.phone || '',
    brandColor: row.brand_color || undefined, brandLogo: row.brand_logo || undefined, status: row.status,
  }, 200, NO_STORE);
}

function riskEligible(row: OverviewRow, now: number): { days: number | null } | null {
  if (row.status !== 'active' || Number(row.carteles_count) === 0) return null;
  const last = row.last_scan_at ? Date.parse(row.last_scan_at) : 0;
  if (last && now - last < RISK_DAYS * 86400000) return null;
  // A dismissal hides the business until a newer scan arrives.
  if (row.dismissed_at && last <= Date.parse(row.dismissed_at)) return null;
  return { days: last ? Math.floor((now - last) / 86400000) : null };
}

async function manufacturerHasRiskAlerts(env: NetworkEnv, tenantId: string): Promise<boolean> {
  const rows = await supabaseServiceRest<Array<{ plan: string }>>(env,
    'tenants?select=plan&type=eq.manufacturer&status=eq.active&id=eq.' + encodeURIComponent(tenantId) + '&limit=1');
  return rows[0]?.plan === 'pro';
}

// /api/manufacturer/businesses[/...]
async function handleManufacturerBusinesses(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!isManufacturer(actor, MANUFACTURER_READERS)) {
    return error(c, 403, 'FORBIDDEN', 'No tenés permisos para ver los comercios de este fabricante.');
  }
  const tenantId = actor.identity.activeTenantId;
  const parts = new URL(c.req.url).pathname.split('/').filter(Boolean);
  const segment = parts[3] ? decodeURIComponent(parts[3]) : '';
  const action = parts[4] || '';
  const method = c.req.method;

  if (!segment && method === 'GET') {
    const rows = await loadOverview(c.env, tenantId);
    return c.json(rows.map((row) => mapBusiness(row, { cartelesCount: Number(row.carteles_count) })), 200, NO_STORE);
  }

  if (segment === 'at-risk' && !action && method === 'GET') {
    if (!await manufacturerHasRiskAlerts(c.env, tenantId)) return c.json([], 200, NO_STORE);
    const now = Date.now();
    const rows = (await loadOverview(c.env, tenantId))
      .map((row) => ({ row, risk: riskEligible(row, now) }))
      .filter((item) => item.risk !== null)
      .sort((a, b) => (a.row.last_scan_at ? Date.parse(a.row.last_scan_at) : 0) - (b.row.last_scan_at ? Date.parse(b.row.last_scan_at) : 0));
    return c.json(rows.map(({ row, risk }) => ({
      business: mapBusiness(row),
      daysWithoutScans: risk!.days,
      cartelesCount: Number(row.carteles_count),
      phone: row.phone || '',
      suggestedMessage: `Hola! ${row.phone ? '¿Cómo están? ' : ''}Vimos que los carteles de ${row.name} no registran actividad reciente. Si necesitan ayuda para reubicarlos o probarlos, estamos para darles una mano.`,
    })), 200, NO_STORE);
  }

  if (!segment) return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta operación todavía no está migrada a Supabase.');
  if (!validResourceId(segment)) return error(c, 404, 'NOT_FOUND', 'No encontramos ese comercio dentro de tu red.');

  if (action === 'dismiss-risk' && method === 'POST') {
    if (!isManufacturer(actor, MANUFACTURER_WRITERS)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para descartar alertas.');
    if (!await manufacturerHasRiskAlerts(c.env, tenantId)) {
      return error(c, 403, 'PLAN_REQUIRED', 'Las alertas están disponibles en un plan pago de fabricante.');
    }
    const linked = (await loadOverview(c.env, tenantId)).some((row) => row.id === segment);
    if (!linked) return error(c, 404, 'NOT_FOUND', 'No encontramos ese comercio en tu red.');
    await supabaseServiceRest(c.env, 'manufacturer_risk_dismissals?on_conflict=manufacturer_id,business_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ manufacturer_id: tenantId, business_id: segment, dismissed_at: new Date().toISOString() }),
    });
    return c.body(null, 204);
  }

  if (!action && method === 'GET') {
    const row = (await loadOverview(c.env, tenantId)).find((item) => item.id === segment);
    if (!row) return error(c, 404, 'NOT_FOUND', 'No encontramos ese comercio dentro de tu red.');
    return c.json(mapBusiness(row, { cartelesCount: Number(row.carteles_count) }), 200, NO_STORE);
  }

  return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta operación todavía no está migrada a Supabase.');
}

// GET /api/manufacturer/users and DELETE /api/manufacturer/users/:id — admin only.
async function handleManufacturerUsers(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!isManufacturer(actor, ['manufacturer_admin'])) {
    return error(c, 403, 'FORBIDDEN', 'Solo el titular puede administrar los accesos del taller.');
  }
  const tenantId = actor.identity.activeTenantId;
  const parts = new URL(c.req.url).pathname.split('/').filter(Boolean);
  const memberId = parts[3] ? decodeURIComponent(parts[3]) : '';

  if (!memberId && c.req.method === 'GET') {
    const memberships = await supabaseServiceRest<Array<{ user_id: string; role: string; created_at: string }>>(c.env,
      'memberships?select=user_id,role,created_at&tenant_id=eq.' + encodeURIComponent(tenantId)
        + '&role=in.(manufacturer_admin,manufacturer_staff,manufacturer_viewer)&order=created_at.asc');
    const ids = memberships.map((item) => item.user_id).filter(validUuid);
    const profiles = ids.length
      ? await supabaseServiceRest<Array<{ id: string; email: string; display_name: string }>>(c.env,
        'profiles?select=id,email,display_name&id=in.(' + ids.join(',') + ')')
      : [];
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    const order: Record<string, number> = { manufacturer_admin: 0, manufacturer_staff: 1, manufacturer_viewer: 2 };
    return c.json(memberships
      .filter((item) => byId.has(item.user_id))
      .sort((a, b) => order[a.role] - order[b.role])
      .map((item) => {
        const profile = byId.get(item.user_id)!;
        return {
          id: item.user_id,
          name: profile.display_name || profile.email,
          email: profile.email,
          role: item.role === 'manufacturer_admin' ? 'owner' : item.role === 'manufacturer_staff' ? 'admin' : 'viewer',
          isBackupAdmin: false,
          addedAt: item.created_at,
        };
      }), 200, NO_STORE);
  }

  if (memberId && c.req.method === 'DELETE' && parts.length === 4) {
    if (!validUuid(memberId) || memberId === actor.identity.user.id) {
      return error(c, 400, 'INVALID_MEMBER', 'No podés quitarte el acceso desde esta pantalla.');
    }
    const removed = await supabaseServiceRest<Array<{ user_id: string }>>(c.env,
      'memberships?user_id=eq.' + memberId + '&tenant_id=eq.' + encodeURIComponent(tenantId)
        + '&role=in.(manufacturer_staff,manufacturer_viewer)&select=user_id', {
        method: 'DELETE', headers: { Prefer: 'return=representation' },
      });
    if (!removed.length) return error(c, 404, 'NOT_FOUND', 'No encontramos ese integrante del taller.');
    return c.json({ success: true }, 200, NO_STORE);
  }

  return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta operación todavía no está migrada a Supabase.');
}

export function registerSupabaseNetworkRoutes<T extends NetworkEnv>(app: Hono<{ Bindings: T }>) {
  const guard = (handler: (c: any) => Promise<Response>) => async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    return handler(c);
  };
  app.use('/api/business/profile/:id', guard(handleBusinessProfile));
  app.use('/api/manufacturer/brand', guard(handleManufacturerBrand));
  app.use('/api/manufacturer/businesses', guard(handleManufacturerBusinesses));
  app.use('/api/manufacturer/businesses/*', guard(handleManufacturerBusinesses));
  // Team invitations are served by supabase-auth; only list/remove members here.
  const users = guard(handleManufacturerUsers);
  app.use('/api/manufacturer/users', users);
  app.use('/api/manufacturer/users/:id', async (c: any, next: any) => {
    if (c.req.param('id') === 'invitations') return next();
    return users(c, next);
  });
}
