import type { Hono } from 'hono';
import { supabaseServiceRest, type SupabaseBindings } from './supabase';
import { resolveSupabaseRouteActor } from './supabase-auth';

interface ReviewsEnv extends SupabaseBindings {
  SUPABASE_AUTH_ENABLED?: string;
  SUPABASE_REVIEWS_ENABLED?: string;
  APP_BASE_URL?: string;
}

interface CartelRow {
  id: string;
  tenant_id: string;
  business_id: string;
  manufacturer_id: string | null;
  short_code: string;
  name: string;
  location_description: string | null;
  target_url: string;
  status: 'active' | 'inactive' | 'replaced' | 'trash';
  nfc_enabled: boolean;
  qr_enabled: boolean;
  lineage_id: string | null;
  replaced_by_cartel_id: string | null;
  replaced_cartel_id: string | null;
  replacement_reason: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function error(c: any, status: number, code: string, message: string) {
  return c.json({ error: { code, message } }, status, { 'Cache-Control': 'no-store' });
}

function enabled(env: ReviewsEnv): boolean {
  return env.SUPABASE_REVIEWS_ENABLED === 'true';
}

function validGoogleDestination(value: string): boolean {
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

function makeShortCode(): string {
  const limit = Math.floor(256 / CODE_ALPHABET.length) * CODE_ALPHABET.length;
  let code = '';
  while (code.length < 7) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const byte of bytes) {
      if (byte >= limit) continue;
      code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      if (code.length === 7) break;
    }
  }
  return code;
}

function mapCartel(row: CartelRow, scansCount = 0, lastScannedAt?: string) {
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
    replacedByCartelId: row.replaced_by_cartel_id || undefined,
    replacedCartelId: row.replaced_cartel_id || undefined,
    replacementReason: row.replacement_reason || undefined,
    deletedAt: row.deleted_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastScannedAt,
    scansCount,
  };
}

async function readCartel(env: ReviewsEnv, id: string, businessId: string): Promise<CartelRow | null> {
  const rows = await supabaseServiceRest<CartelRow[]>(env,
    'cartels?select=*&business_id=eq.' + encodeURIComponent(businessId)
      + '&or=(id.eq.' + encodeURIComponent(id) + ',short_code.eq.' + encodeURIComponent(id) + ')&limit=1');
  return rows[0] || null;
}

async function listBusinessCartels(env: ReviewsEnv, businessId: string, includeTrash: boolean) {
  const rows = await supabaseServiceRest<CartelRow[]>(env,
    'cartels?select=*&business_id=eq.' + encodeURIComponent(businessId)
      + '&order=created_at.desc&limit=1000');
  if (!rows.length) return [];
  const visibleRows = includeTrash ? rows : rows.filter((row) => row.status !== 'trash' && row.status !== 'replaced');
  const stats = await supabaseServiceRest<Array<{ lineage_id: string; scans_count: number; last_scanned_at: string | null }>>(
    env, 'rpc/business_cartel_scan_stats', {
      method: 'POST', body: JSON.stringify({ p_business_id: businessId }),
    },
  );
  const byLineage = new Map(stats.map((item) => [item.lineage_id, item]));
  return visibleRows.map((row) => {
    const summary = byLineage.get(row.lineage_id || row.id);
    return mapCartel(row, Number(summary?.scans_count || 0), summary?.last_scanned_at || undefined);
  });
}

function canReadBusiness(actor: any): boolean {
  return actor.identity.tenant.type === 'business'
    && ['business_owner', 'business_staff'].includes(actor.identity.user.role);
}

function canReadManufacturer(actor: any): boolean {
  return actor.identity.tenant.type === 'manufacturer'
    && ['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(actor.identity.user.role);
}

function canWriteBusiness(actor: any): boolean {
  return actor.identity.tenant.type === 'business' && actor.identity.user.role === 'business_owner';
}

function canWriteManufacturer(actor: any): boolean {
  return actor.identity.tenant.type === 'manufacturer'
    && ['manufacturer_admin', 'manufacturer_staff'].includes(actor.identity.user.role);
}

async function requireActor(c: any): Promise<{ actor: any; response: Response | null }> {
  if (c.env.SUPABASE_AUTH_ENABLED !== 'true') {
    return { actor: null, response: error(c, 503, 'SUPABASE_AUTH_NOT_ENABLED', 'La autenticación nueva todavía no está habilitada.') };
  }
  const actor = await resolveSupabaseRouteActor(c);
  if (!actor) return { actor: null, response: error(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.') };
  return { actor, response: null };
}

async function handleBusinessStands(c: any) {
  const method = c.req.method;
  const parts = new URL(c.req.url).pathname.split('/').filter(Boolean);
  const id = parts[3] ? decodeURIComponent(parts[3]) : '';
  const suffix = parts[4] || '';
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;

  const businessId = actor.identity.activeTenantId;

  if (method === 'POST' && suffix === 'replace' && canReadManufacturer(actor)) {
    if (!canWriteManufacturer(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para reemplazar carteles de este fabricante.');
    const body = await c.req.json().catch(() => null) as any;
    const matches = await supabaseServiceRest<CartelRow[]>(c.env,
      'cartels?select=*&manufacturer_id=eq.' + encodeURIComponent(businessId)
        + '&or=(id.eq.' + encodeURIComponent(id) + ',short_code.eq.' + encodeURIComponent(id) + ')&status=eq.active&limit=1');
    const cartel = matches[0];
    if (!cartel) return error(c, 404, 'NOT_FOUND', 'Cartel activo no encontrado en tu red.');
    const name = typeof body?.name === 'string' ? body.name.trim() : cartel.name;
    const location = typeof body?.locationDescription === 'string' ? body.locationDescription.trim() : (cartel.location_description || '');
    const targetUrl = typeof body?.targetUrl === 'string' ? body.targetUrl.trim() : cartel.target_url;
    const reason = ['broken', 'lost', 'chip_failure', 'design_update'].includes(body?.reason) ? body.reason : 'design_update';
    if (!name || name.length > 100 || location.length > 160 || !validGoogleDestination(targetUrl)) {
      return error(c, 400, 'INVALID_REPLACEMENT', 'Revisá el nombre, la ubicación y el enlace de Google.');
    }
    const result = await supabaseServiceRest<{ old: CartelRow; new: CartelRow }>(c.env, 'rpc/replace_cartel', {
      method: 'POST',
      body: JSON.stringify({
        p_cartel_id: cartel.id, p_actor_user_id: actor.resolved.user.id,
        p_actor_tenant_id: businessId, p_actor_role: actor.identity.user.role,
        p_name: name, p_location_description: location, p_target_url: targetUrl, p_reason: reason,
      }),
    });
    if (!result?.new) return error(c, 409, 'REPLACEMENT_CONFLICT', 'El cartel ya fue reemplazado. Actualizá la lista e intentá nuevamente.');
    return c.json({ old: mapCartel(result.old), new: mapCartel(result.new) }, 201);
  }

  if (!canReadBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para acceder a estos carteles.');

  if (!id && method === 'GET') {
    return c.json(await listBusinessCartels(c.env, businessId, c.req.query('includeTrash') === 'true'), 200, { 'Cache-Control': 'no-store' });
  }

  if (!id && method === 'POST') {
    if (!canWriteBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'Solo el titular del comercio puede crear carteles.');
    const body = await c.req.json().catch(() => null) as any;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const location = typeof body?.locationDescription === 'string' ? body.locationDescription.trim() : '';
    const targetUrl = typeof body?.targetUrl === 'string' ? body.targetUrl.trim() : '';
    if (!name || name.length > 100 || location.length > 160 || !validGoogleDestination(targetUrl)) {
      return error(c, 400, 'INVALID_CARTEL', 'Completá el nombre y usá un enlace HTTPS válido de Google Reseñas.');
    }

    const tenants = await supabaseServiceRest<Array<{ id: string; type: string; status: string; plan: string; manufacturer_id: string | null }>>(c.env,
      'tenants?select=id,type,status,plan,manufacturer_id&id=eq.' + encodeURIComponent(businessId) + '&limit=1');
    const tenant = tenants[0];
    if (!tenant || tenant.type !== 'business' || tenant.status !== 'active') {
      return error(c, 404, 'BUSINESS_NOT_FOUND', 'No encontramos el comercio activo.');
    }
    const supplied = await supabaseServiceRest<Array<{ id: string }>>(c.env,
      'cartels?select=id&business_id=eq.' + encodeURIComponent(businessId) + '&manufacturer_id=not.is.null&limit=1');
    if (tenant.manufacturer_id || supplied.length) {
      return error(c, 403, 'MANUFACTURER_SUPPLIED_CARTELS', 'Los nuevos carteles de tu comercio se gestionan con el fabricante que te los proporciona.');
    }

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const limit = tenant.plan === 'pro' ? 100 : 10;
    const ownRows = await supabaseServiceRest<Array<{ id: string }>>(c.env,
      'cartels?select=id&business_id=eq.' + encodeURIComponent(businessId)
        + '&manufacturer_id=is.null&status=neq.trash&replaced_cartel_id=is.null&created_at=gte.' + encodeURIComponent(monthStart)
        + '&limit=' + String(limit + 1));
    if (ownRows.length >= limit) {
      return error(c, 409, 'PLAN_LIMIT_REACHED', 'Tu plan incluye ' + limit + ' carteles nuevos por mes. Los reemplazos físicos no consumen cupo.');
    }

    let shortCode = '';
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = makeShortCode();
      const [cartels, staff] = await Promise.all([
        supabaseServiceRest<Array<{ id: string }>>(c.env, 'cartels?select=id&short_code=eq.' + candidate + '&limit=1'),
        supabaseServiceRest<Array<{ id: string }>>(c.env, 'business_staff?select=id&short_code=eq.' + candidate + '&limit=1'),
      ]);
      if (!cartels.length && !staff.length) { shortCode = candidate; break; }
    }
    if (!shortCode) return error(c, 503, 'CODE_GENERATION_FAILED', 'No pudimos generar un enlace único. Intentá otra vez.');

    const idNew = crypto.randomUUID();
    const created = await supabaseServiceRest<CartelRow[]>(c.env, 'cartels', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        id: idNew, tenant_id: businessId, business_id: businessId, manufacturer_id: null,
        short_code: shortCode, name, location_description: location || null, target_url: targetUrl,
        status: 'active', nfc_enabled: body?.nfcEnabled !== false, qr_enabled: body?.qrEnabled !== false,
        lineage_id: idNew,
      }),
    });
    if (!created[0]) return error(c, 500, 'CARTEL_CREATE_FAILED', 'No pudimos crear el cartel. Intentá nuevamente.');
    return c.json(mapCartel(created[0]), 201, { 'Cache-Control': 'no-store' });
  }

  if (!id) return error(c, 404, 'NOT_FOUND', 'Ruta de carteles no encontrada.');

  if (method === 'POST' && suffix === 'test-scan') {
    const body = await c.req.json().catch(() => null) as any;
    const channel = body?.channel === 'nfc' ? 'nfc' : body?.channel === 'qr' ? 'qr' : null;
    if (!channel) return error(c, 400, 'INVALID_CHANNEL', 'Canal de prueba no válido.');
    const cartel = await readCartel(c.env, id, businessId);
    if (!cartel || cartel.status !== 'active' || (channel === 'nfc' && !cartel.nfc_enabled) || (channel === 'qr' && !cartel.qr_enabled)) {
      return error(c, 404, 'NOT_FOUND', 'Cartel o canal no disponible.');
    }
    await supabaseServiceRest(c.env, 'scans', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ id: crypto.randomUUID(), cartel_id: cartel.id, channel, is_test: true }),
    });
    return c.json({ targetUrl: cartel.target_url, cartel: mapCartel(cartel), test: true }, 200, { 'Cache-Control': 'no-store' });
  }

  if (method === 'POST' && suffix === 'test-link') {
    const cartel = await readCartel(c.env, id, businessId);
    if (!cartel) return error(c, 404, 'NOT_FOUND', 'Cartel no encontrado.');
    const valid = cartel.status === 'active' && validGoogleDestination(cartel.target_url)
      && (cartel.nfc_enabled || cartel.qr_enabled);
    return c.json({ valid, httpStatus: valid ? 302 : 404, finalUrl: valid ? cartel.target_url : '' });
  }

  if (method === 'GET' && suffix === 'qr') {
    const cartel = await readCartel(c.env, id, businessId);
    if (!cartel || !cartel.qr_enabled) return error(c, 404, 'NOT_FOUND', 'Cartel o QR no disponible.');
    return c.json({ qrUrl: 'https://r.tabora.ar/' + cartel.short_code + '?via=qr' });
  }

  if (method === 'POST' && suffix === 'replace') {
    if (!canWriteBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'Solo el titular puede reemplazar carteles independientes.');
    const body = await c.req.json().catch(() => null) as any;
    const cartel = await readCartel(c.env, id, businessId);
    if (!cartel || cartel.status !== 'active' || cartel.manufacturer_id) return error(c, 404, 'NOT_FOUND', 'Cartel independiente activo no encontrado.');
    const name = typeof body?.name === 'string' ? body.name.trim() : cartel.name;
    const location = typeof body?.locationDescription === 'string' ? body.locationDescription.trim() : (cartel.location_description || '');
    const targetUrl = typeof body?.targetUrl === 'string' ? body.targetUrl.trim() : cartel.target_url;
    const reason = ['broken', 'lost', 'chip_failure', 'design_update'].includes(body?.reason) ? body.reason : 'design_update';
    if (!name || name.length > 100 || location.length > 160 || !validGoogleDestination(targetUrl)) {
      return error(c, 400, 'INVALID_REPLACEMENT', 'Revisá el nombre, la ubicación y el enlace de Google.');
    }
    const replaced = await supabaseServiceRest<{ old: CartelRow; new: CartelRow }>(c.env, 'rpc/replace_cartel', {
      method: 'POST',
      body: JSON.stringify({
        p_cartel_id: cartel.id, p_actor_user_id: actor.resolved.user.id,
        p_actor_tenant_id: businessId, p_actor_role: actor.identity.user.role,
        p_name: name, p_location_description: location, p_target_url: targetUrl, p_reason: reason,
      }),
    });
    if (!replaced?.new) return error(c, 409, 'REPLACEMENT_CONFLICT', 'El cartel ya fue reemplazado. Actualizá la lista e intentá nuevamente.');
    return c.json({ old: mapCartel(replaced.old), new: mapCartel(replaced.new) }, 201);
  }

  if (method === 'GET' && suffix === 'detail') {
    const cartel = await readCartel(c.env, id, businessId);
    if (!cartel) return error(c, 404, 'NOT_FOUND', 'Cartel no encontrado.');
    const summary = await supabaseServiceRest<any>(c.env, 'rpc/cartel_scan_detail', {
      method: 'POST',
      body: JSON.stringify({ p_business_id: businessId, p_lineage_id: cartel.lineage_id || cartel.id }),
    });
    const timeline = (summary.timeline || []).map((scan: any) => ({
      id: scan.id, cartelId: cartel.id, type: 'scan', title: 'Interacción registrada',
      description: scan.channel === 'nfc' ? 'Acceso mediante chip NFC'
        : scan.channel === 'qr' ? 'Acceso mediante código QR'
        : 'Acceso mediante enlace sin canal identificado',
      timestamp: scan.created_at,
    }));
    timeline.push({
      id: 'created-' + cartel.id, cartelId: cartel.id, type: 'created',
      title: 'Cartel creado', description: 'Enlace permanente de redirección asignado',
      timestamp: cartel.created_at,
    });
    return c.json({
      cartel: mapCartel(cartel, Number(summary.totalScans || 0)),
      totalScans: Number(summary.totalScans || 0),
      monthScans: Number(summary.monthScans || 0),
      nfcScans: Number(summary.nfcScans || 0),
      qrScans: Number(summary.qrScans || 0),
      peakHour: summary.peakHour || 'Sin datos suficientes',
      peakDay: summary.peakDay || 'Sin datos suficientes',
      privacyMessage: 'No registramos el dispositivo ni la ubicación del visitante. Guardamos el cartel, el canal y la fecha.',
      timeline,
    });
  }

  if (method === 'GET') {
    const cartel = await readCartel(c.env, id, businessId);
    return cartel ? c.json(mapCartel(cartel)) : error(c, 404, 'NOT_FOUND', 'Cartel no encontrado.');
  }

  if (method === 'PATCH') {
    if (!canWriteBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'Solo el titular del comercio puede modificar carteles.');
    const body = await c.req.json().catch(() => null) as any;
    const cartel = await readCartel(c.env, id, businessId);
    if (!cartel) return error(c, 404, 'NOT_FOUND', 'Cartel no encontrado.');
    if (cartel.status === 'replaced') return error(c, 409, 'CARTEL_REPLACED', 'Este cartel fue reemplazado y su enlace anterior ya no se puede reactivar.');
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body?.name === 'string') {
      const name = body.name.trim();
      if (!name || name.length > 100) return error(c, 400, 'INVALID_NAME', 'El nombre del cartel no es válido.');
      patch.name = name;
    }
    if (typeof body?.locationDescription === 'string') {
      const location = body.locationDescription.trim();
      if (location.length > 160) return error(c, 400, 'INVALID_LOCATION', 'La ubicación es demasiado larga.');
      patch.location_description = location || null;
    }
    if (typeof body?.targetUrl === 'string') {
      const target = body.targetUrl.trim();
      if (!validGoogleDestination(target)) return error(c, 400, 'INVALID_URL', 'Solo se permiten enlaces HTTPS oficiales de Google.');
      patch.target_url = target;
    }
    if (typeof body?.nfcEnabled === 'boolean') patch.nfc_enabled = body.nfcEnabled;
    if (typeof body?.qrEnabled === 'boolean') patch.qr_enabled = body.qrEnabled;
    if (typeof body?.status === 'string') {
      const status = ['retirado', 'trash'].includes(body.status) ? 'trash'
        : ['activo', 'active'].includes(body.status) ? 'active'
        : body.status === 'inactive' ? 'inactive' : null;
      if (!status) return error(c, 400, 'INVALID_STATUS', 'Estado de cartel no válido.');
      patch.status = status;
      patch.deleted_at = status === 'trash' ? new Date().toISOString() : null;
    }
    const rows = await supabaseServiceRest<CartelRow[]>(c.env,
      'cartels?id=eq.' + encodeURIComponent(cartel.id) + '&business_id=eq.' + encodeURIComponent(businessId) + '&select=*', {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch),
      });
    return rows[0] ? c.json(mapCartel(rows[0])) : error(c, 404, 'NOT_FOUND', 'Cartel no encontrado.');
  }

  return error(c, 405, 'METHOD_NOT_ALLOWED', 'Método no permitido para este cartel.');
}

async function readScans(env: ReviewsEnv, cartelIds: string[], days: number) {
  if (!cartelIds.length) return [];
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const all: Array<{ id: string; cartel_id: string; channel: string; created_at: string; staff_id?: string | null }> = [];
  const pageSize = 1000;
  for (let start = 0; start < cartelIds.length; start += 100) {
    const chunk = cartelIds.slice(start, start + 100);
    const endpoint = 'scans?select=id,cartel_id,channel,created_at,staff_id&is_test=eq.false&created_at=gte.'
      + encodeURIComponent(since) + '&cartel_id=in.(' + chunk.map(encodeURIComponent).join(',') + ')'
      + '&order=created_at.desc';
    for (let offset = 0; offset < 20000; offset += pageSize) {
      const page = await supabaseServiceRest<typeof all>(env, endpoint, {
        headers: { 'Range-Unit': 'items', Range: offset + '-' + (offset + pageSize - 1) },
      });
      all.push(...page);
      if (page.length < pageSize) break;
    }
  }
  all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return all.slice(0, 20000);
}

async function readStaffScans(env: ReviewsEnv, staffIds: string[], since: string) {
  const counts = new Map<string, number>();
  for (let start = 0; start < staffIds.length; start += 100) {
    const chunk = staffIds.slice(start, start + 100);
    const endpoint = 'scans?select=staff_id&staff_id=not.is.null&is_test=eq.false&created_at=gte.'
      + encodeURIComponent(since) + '&staff_id=in.(' + chunk.map(encodeURIComponent).join(',') + ')';
    for (let offset = 0; offset < 10000; offset += 1000) {
      const page = await supabaseServiceRest<Array<{ staff_id: string }>>(env, endpoint, {
        headers: { 'Range-Unit': 'items', Range: offset + '-' + (offset + 999) },
      });
      for (const row of page) counts.set(row.staff_id, (counts.get(row.staff_id) || 0) + 1);
      if (page.length < 1000) break;
    }
  }
  return counts;
}

async function handleBusinessStaff(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!canReadBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para acceder al equipo de este comercio.');
  const businessId = actor.identity.activeTenantId;
  const parts = new URL(c.req.url).pathname.split('/').filter(Boolean);
  const staffId = parts[3] ? decodeURIComponent(parts[3]) : '';

  if (c.req.method === 'GET' && !staffId) {
    const rows = await supabaseServiceRest<Array<{ id: string; tenant_id: string; name: string; role: string; short_code: string; active: boolean; created_at: string }>>(c.env,
      'business_staff?select=id,tenant_id,name,role,short_code,active,created_at&tenant_id=eq.'
        + encodeURIComponent(businessId) + '&active=eq.true&order=created_at.asc&limit=500');
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
    const counts = await readStaffScans(c.env, rows.map((row) => row.id), monthStart);
    const ranked = rows.map((row) => ({
      id: row.id, businessId: row.tenant_id, name: row.name, role: row.role, shortCode: row.short_code,
      scansThisMonth: counts.get(row.id) || 0, active: row.active,
    })).sort((a, b) => b.scansThisMonth - a.scansThisMonth);
    return c.json(ranked.map((row, index) => ({ ...row, rank: index + 1 })), 200, { 'Cache-Control': 'no-store' });
  }

  if (!staffId && c.req.method === 'POST') {
    if (!canWriteBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'Solo el titular puede administrar colaboradores.');
    const body = await c.req.json().catch(() => null) as any;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const role = typeof body?.role === 'string' ? body.role.trim() : '';
    if (!name || name.length > 80 || !role || role.length > 60) {
      return error(c, 400, 'INVALID_STAFF', 'Revisá el nombre y el puesto del colaborador.');
    }
    let shortCode = '';
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = makeShortCode();
      const [cartels, staff] = await Promise.all([
        supabaseServiceRest<Array<{ id: string }>>(c.env, 'cartels?select=id&short_code=eq.' + candidate + '&limit=1'),
        supabaseServiceRest<Array<{ id: string }>>(c.env, 'business_staff?select=id&short_code=eq.' + candidate + '&limit=1'),
      ]);
      if (!cartels.length && !staff.length) { shortCode = candidate; break; }
    }
    if (!shortCode) return error(c, 503, 'CODE_GENERATION_FAILED', 'No pudimos generar un enlace único. Intentá otra vez.');
    const id = crypto.randomUUID();
    const created = await supabaseServiceRest<Array<{ id: string; tenant_id: string; name: string; role: string; short_code: string; active: boolean }>>(c.env, 'business_staff', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ id, tenant_id: businessId, name, role, short_code: shortCode, active: true }),
    });
    const row = created[0];
    if (!row) return error(c, 500, 'STAFF_CREATE_FAILED', 'No pudimos crear el colaborador.');
    return c.json({ id: row.id, businessId: row.tenant_id, name: row.name, role: row.role, shortCode: row.short_code, scansThisMonth: 0, rank: 1, active: true }, 201);
  }

  if (staffId && c.req.method === 'PATCH') {
    if (!canWriteBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'Solo el titular puede editar colaboradores.');
    const body = await c.req.json().catch(() => null) as any;
    const current = await supabaseServiceRest<Array<{ id: string; name: string; role: string }>>(c.env,
      'business_staff?select=id,name,role&id=eq.' + encodeURIComponent(staffId)
        + '&tenant_id=eq.' + encodeURIComponent(businessId) + '&active=eq.true&limit=1');
    if (!current[0]) return error(c, 404, 'NOT_FOUND', 'Colaborador no encontrado o inactivo.');
    const name = body?.name === undefined ? current[0].name : (typeof body.name === 'string' ? body.name.trim() : '');
    const role = body?.role === undefined ? current[0].role : (typeof body.role === 'string' ? body.role.trim() : '');
    if (!name || name.length > 80 || !role || role.length > 60) return error(c, 400, 'INVALID_STAFF', 'Revisá el nombre y el puesto del colaborador.');
    const rows = await supabaseServiceRest<Array<{ id: string; tenant_id: string; name: string; role: string }>>(c.env,
      'business_staff?id=eq.' + encodeURIComponent(staffId) + '&tenant_id=eq.' + encodeURIComponent(businessId) + '&select=*', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ name, role, updated_at: new Date().toISOString() }),
      });
    return rows[0] ? c.json({ id: rows[0].id, businessId: rows[0].tenant_id, name: rows[0].name, role: rows[0].role }) : error(c, 404, 'NOT_FOUND', 'Colaborador no encontrado.');
  }

  if (staffId && c.req.method === 'DELETE') {
    if (!canWriteBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'Solo el titular puede quitar colaboradores.');
    const rows = await supabaseServiceRest<Array<{ id: string }>>(c.env,
      'business_staff?id=eq.' + encodeURIComponent(staffId) + '&tenant_id=eq.' + encodeURIComponent(businessId) + '&active=eq.true&select=id', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ active: false, updated_at: new Date().toISOString() }),
      });
    return rows.length ? c.json({ success: true }) : error(c, 404, 'NOT_FOUND', 'Colaborador no encontrado o ya inactivo.');
  }

  return error(c, 405, 'METHOD_NOT_ALLOWED', 'Método no permitido para esta ruta del equipo.');
}

async function handleBusinessAlerts(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!canReadBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para ver las alertas de este comercio.');
  const businessId = actor.identity.activeTenantId;
  if (c.req.method === 'GET') {
    const rows = await supabaseServiceRest<Array<{ id: string; tenant_id: string; type: string; title: string; message: string; severity: string; read_at: string | null; created_at: string }>>(c.env,
      'business_alerts?select=id,tenant_id,type,title,message,severity,read_at,created_at&tenant_id=eq.'
        + encodeURIComponent(businessId) + '&order=created_at.desc&limit=100');
    return c.json(rows.map((row) => ({
      id: row.id, tenantId: row.tenant_id, type: row.type, title: row.title, message: row.message,
      severity: row.severity, read: Boolean(row.read_at), createdAt: row.created_at,
    })), 200, { 'Cache-Control': 'no-store' });
  }
  if (c.req.method === 'PATCH') {
    const body = await c.req.json().catch(() => null) as any;
    const alertId = typeof body?.alertId === 'string' ? body.alertId.trim() : '';
    if (!alertId || body?.read !== true) return error(c, 400, 'INVALID_ALERT_UPDATE', 'La actualización de alerta no es válida.');
    const rows = await supabaseServiceRest<Array<{ id: string }>>(c.env,
      'business_alerts?id=eq.' + encodeURIComponent(alertId) + '&tenant_id=eq.' + encodeURIComponent(businessId) + '&select=id', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ read_at: new Date().toISOString() }),
      });
    return rows.length ? c.body(null, 204) : error(c, 404, 'NOT_FOUND', 'Alerta no encontrada.');
  }
  return error(c, 405, 'METHOD_NOT_ALLOWED', 'Método no permitido para las alertas.');
}

async function handleBusinessReports(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!canReadBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para ver los reportes de este comercio.');
  const businessId = actor.identity.activeTenantId;
  const path = new URL(c.req.url).pathname;
  const now = new Date();
  if (path.endsWith('/settings')) {
    if (c.req.method === 'GET') {
      const rows = await supabaseServiceRest<Array<{ delivery_day: string; delivery_hour: string; channel: string; email_recipient: string; whatsapp_phone: string }>>(c.env,
        'business_report_settings?select=delivery_day,delivery_hour,channel,email_recipient,whatsapp_phone&tenant_id=eq.'
          + encodeURIComponent(businessId) + '&limit=1');
      const row = rows[0];
      return c.json({
        deliveryDay: row?.delivery_day || 'monday', deliveryHour: row?.delivery_hour || '09:00',
        channel: row?.channel || 'email', emailRecipient: row?.email_recipient || actor.identity.user.email,
        whatsappPhone: row?.whatsapp_phone || '',
      });
    }
    if (c.req.method === 'PATCH') {
      if (!canWriteBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'Solo el titular puede modificar los reportes.');
      const body = await c.req.json().catch(() => null) as any;
      const deliveryDay = ['monday','friday','sunday'].includes(body?.deliveryDay) ? body.deliveryDay : null;
      const deliveryHour = typeof body?.deliveryHour === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.deliveryHour) ? body.deliveryHour : null;
      const channel = ['email','whatsapp','both'].includes(body?.channel) ? body.channel : null;
      const emailRecipient = typeof body?.emailRecipient === 'string' ? body.emailRecipient.trim() : (actor.identity.user.email || '');
      const whatsappPhone = typeof body?.whatsappPhone === 'string' ? body.whatsappPhone.trim() : '';
      const emailValid = !['email', 'both'].includes(channel || '') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRecipient);
      const phoneValid = !['whatsapp', 'both'].includes(channel || '') || /^\+?[0-9 ()-]{8,24}$/.test(whatsappPhone);
      if (!deliveryDay || !deliveryHour || !channel || emailRecipient.length > 254 || whatsappPhone.length > 32 || !emailValid || !phoneValid) {
        return error(c, 400, 'INVALID_REPORT_SETTINGS', 'Revisá el día, horario, correo y teléfono de entrega.');
      }
      const rows = await supabaseServiceRest<Array<{ tenant_id: string; delivery_day: string; delivery_hour: string; channel: string; email_recipient: string; whatsapp_phone: string }>>(c.env,
        'business_report_settings?on_conflict=tenant_id&select=tenant_id,delivery_day,delivery_hour,channel,email_recipient,whatsapp_phone', {
          method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({ tenant_id: businessId, delivery_day: deliveryDay, delivery_hour: deliveryHour, channel, email_recipient: emailRecipient, whatsapp_phone: whatsappPhone, updated_at: now.toISOString() }),
        });
      const saved = rows[0];
      if (!saved) return error(c, 500, 'REPORT_SETTINGS_SAVE_FAILED', 'No pudimos guardar la configuración de reportes.');
      return c.json({
        deliveryDay: saved.delivery_day, deliveryHour: saved.delivery_hour, channel: saved.channel,
        emailRecipient: saved.email_recipient, whatsappPhone: saved.whatsapp_phone,
      });
    }
  }

  const cartels = await supabaseServiceRest<CartelRow[]>(c.env,
    'cartels?select=*&business_id=eq.' + encodeURIComponent(businessId) + '&order=created_at.desc&limit=1000');
  const scans = await readScans(c.env, cartels.map((row) => row.id), path.endsWith('/weekly-preview') ? 14 : 730);
  const cartelById = new Map(cartels.map((row) => [row.id, row]));
  const currentByLineage = new Map<string, CartelRow>();
  for (const row of cartels) {
    const lineage = row.lineage_id || row.id;
    if (row.status === 'active' || !currentByLineage.has(lineage)) currentByLineage.set(lineage, row);
  }
  if (path.endsWith('/weekly-preview')) {
    const current = scans.filter((scan) => new Date(scan.created_at).getTime() >= now.getTime() - 7 * 86400000);
    const previous = scans.filter((scan) => {
      const time = new Date(scan.created_at).getTime();
      return time >= now.getTime() - 14 * 86400000 && time < now.getTime() - 7 * 86400000;
    });
    const topCounts = new Map<string, number>();
    for (const scan of current) {
      const source = cartelById.get(scan.cartel_id);
      if (!source) continue;
      const currentCartel = currentByLineage.get(source.lineage_id || source.id) || source;
      topCounts.set(currentCartel.id, (topCounts.get(currentCartel.id) || 0) + 1);
    }
    const topId = [...topCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const top = topId ? currentByLineage.get([...currentByLineage.keys()].find((key) => currentByLineage.get(key)?.id === topId) || '') : null;
    const quiet = cartels.filter((row) => row.status === 'active').sort((a, b) => {
      const count = (id: string) => current.filter((scan) => {
        const source = cartelById.get(scan.cartel_id);
        return source && (source.lineage_id || source.id) === id;
      }).length;
      return count(a.lineage_id || a.id) - count(b.lineage_id || b.id);
    })[0];
    const delta = previous.length ? Math.round(((current.length - previous.length) / previous.length) * 100) : null;
    const format = (date: Date) => date.toLocaleDateString('es-AR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
    const comparison = delta === null ? 'Todavía no hay una semana anterior con actividad para comparar.' : (delta >= 0 ? '+' : '') + delta + '% frente a la semana anterior.';
    return c.json({
      period: format(new Date(now.getTime() - 7 * 86400000)) + ' - ' + format(now),
      line1: 'En los últimos 7 días se registraron ' + current.length + ' interacciones reales (' + current.filter((scan) => scan.channel === 'qr').length + ' QR y ' + current.filter((scan) => scan.channel === 'nfc').length + ' NFC). ' + comparison,
      line2: top ? 'El cartel "' + top.name + '" fue el más activo con ' + (topCounts.get(top.id) || 0) + ' interacciones.' : 'Todavía no hay interacciones reales registradas en este período.',
      line3: 'Las reseñas de Google no están conectadas: no calculamos ni inventamos reseñas potenciales.',
      suggestedAction: quiet ? 'El cartel "' + quiet.name + '" fue el de menor actividad esta semana. Revisá su ubicación y que el QR/NFC esté visible.' : 'Activá tus carteles en los puntos donde tus clientes puedan verlos fácilmente.',
    });
  }
  const byMonth = new Map<string, { total: number; nfc: number; qr: number; top: Map<string, number> }>();
  for (const scan of scans) {
    const month = scan.created_at.slice(0, 7);
    const row = byMonth.get(month) || { total: 0, nfc: 0, qr: 0, top: new Map<string, number>() };
    row.total += 1;
    if (scan.channel === 'nfc') row.nfc += 1;
    if (scan.channel === 'qr') row.qr += 1;
    const source = cartelById.get(scan.cartel_id);
    if (source) {
      const currentCartel = currentByLineage.get(source.lineage_id || source.id) || source;
      row.top.set(currentCartel.id, (row.top.get(currentCartel.id) || 0) + 1);
    }
    byMonth.set(month, row);
  }
  const reports = [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 24).map(([month, row]) => ({
    id: month, businessId, month, totalScans: row.total, nfcScans: row.nfc, qrScans: row.qr,
    ...(row.top.size ? { topCartelId: [...row.top.entries()].sort((a, b) => b[1] - a[1])[0][0] } : {}),
  }));
  return c.json(reports, 200, { 'Cache-Control': 'no-store' });
}

async function handleBusinessSummary(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!canReadBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para ver las métricas de este comercio.');
  const businessId = actor.identity.activeTenantId;
  const range = c.req.query('range') === '30d' ? 30 : 7;
  const allCartels = await supabaseServiceRest<CartelRow[]>(c.env,
    'cartels?select=*&business_id=eq.' + encodeURIComponent(businessId) + '&order=created_at.desc&limit=1000');
  const scans = await readScans(c.env, allCartels.map((row) => row.id), range);
  const currentByLineage = new Map<string, CartelRow>();
  const byId = new Map(allCartels.map((row) => [row.id, row]));
  for (const row of allCartels) {
    const lineage = row.lineage_id || row.id;
    if (row.status === 'active' || !currentByLineage.has(lineage)) currentByLineage.set(lineage, row);
  }

  const daily = new Map<string, { date: string; nfc: number; qr: number; total: number }>();
  for (let offset = range - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.now() - offset * 86400000);
    const key = date.toISOString().slice(0, 10);
    daily.set(key, { date: key.slice(8, 10) + '/' + key.slice(5, 7), nfc: 0, qr: 0, total: 0 });
  }
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
  const grouped = new Map<string, { cartelId: string; name: string; scans: number; nfc: number; qr: number }>();
  const recentScans = scans.slice(0, 20).map((scan) => {
    const source = byId.get(scan.cartel_id);
    const current = source ? currentByLineage.get(source.lineage_id || source.id) || source : null;
    return {
      id: scan.id, cartelId: current?.id || scan.cartel_id,
      cartelName: current?.name || 'Cartel', channel: scan.channel, timestamp: scan.created_at,
    };
  });
  for (const scan of scans) {
    const source = byId.get(scan.cartel_id);
    if (!source) continue;
    const current = currentByLineage.get(source.lineage_id || source.id) || source;
    const group = grouped.get(current.id) || { cartelId: current.id, name: current.name, scans: 0, nfc: 0, qr: 0 };
    group.scans += 1;
    if (scan.channel === 'nfc') group.nfc += 1;
    if (scan.channel === 'qr') group.qr += 1;
    grouped.set(current.id, group);

    const date = new Date(scan.created_at);
    const key = date.toISOString().slice(0, 10);
    const bucket = daily.get(key);
    if (bucket) {
      bucket.total += 1;
      if (scan.channel === 'nfc') bucket.nfc += 1;
      if (scan.channel === 'qr') bucket.qr += 1;
    }
    hourly[date.getUTCHours()].count += 1;
  }
  const totalScans = scans.length;
  return c.json({
    totalScans,
    nfcScans: scans.filter((scan) => scan.channel === 'nfc').length,
    qrScans: scans.filter((scan) => scan.channel === 'qr').length,
    activeCartelesCount: allCartels.filter((row) => row.status === 'active').length,
    scansByDay: [...daily.values()],
    scansByHour: hourly,
    topCarteles: [...grouped.values()].sort((a, b) => b.scans - a.scans).slice(0, 10),
    recentScans,
  }, 200, { 'Cache-Control': 'no-store' });
}

async function handleManufacturerSummary(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!canReadManufacturer(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para ver las métricas de este fabricante.');
  const manufacturerId = actor.identity.activeTenantId;
  const cartels = await supabaseServiceRest<CartelRow[]>(c.env,
    'cartels?select=*&manufacturer_id=eq.' + encodeURIComponent(manufacturerId) + '&order=created_at.desc&limit=5000');
  const activeCartels = cartels.filter((row) => row.status === 'active');
  const businessIds = [...new Set(cartels.map((row) => row.business_id))];
  const scans = await readScans(c.env, cartels.map((row) => row.id), 30);
  const daily = new Map<string, { day: string; scans: number }>();
  for (let offset = 29; offset >= 0; offset -= 1) {
    const key = new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
    daily.set(key, { day: key, scans: 0 });
  }
  const latestByBusiness = new Map<string, number>();
  const cartelById = new Map(cartels.map((row) => [row.id, row]));
  for (const scan of scans) {
    const dateKey = new Date(scan.created_at).toISOString().slice(0, 10);
    const bucket = daily.get(dateKey);
    if (bucket) bucket.scans += 1;
    const cartel = cartelById.get(scan.cartel_id);
    if (cartel) latestByBusiness.set(cartel.business_id, Math.max(latestByBusiness.get(cartel.business_id) || 0, new Date(scan.created_at).getTime()));
  }
  const riskThreshold = Date.now() - 14 * 86400000;
  const atRiskCount = new Set(activeCartels.filter((row) => (latestByBusiness.get(row.business_id) || 0) < riskThreshold).map((row) => row.business_id)).size;
  // Network totals are aggregate only; no business-by-business scan data is exposed to manufacturers.
  return c.json({
    businessesCount: businessIds.length,
    activeCartelesCount: activeCartels.length,
    atRiskCount,
    scans30d: scans.length,
    qrScans30d: scans.filter((scan) => scan.channel === 'qr').length,
    nfcScans30d: scans.filter((scan) => scan.channel === 'nfc').length,
    scansByDay: [...daily.values()],
    topCartel: null,
    mrr: null,
  }, 200, { 'Cache-Control': 'no-store' });
}

async function handleBusinessStaff(c: any) {
  const auth = await requireActor(c);
  if (auth.response) return auth.response;
  const actor = auth.actor;
  if (!canReadBusiness(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para ver el equipo.');
  const businessId = actor.identity.activeTenantId;
  const path = new URL(c.req.url).pathname;
  const parts = path.split('/').filter(Boolean);
  const staffId = parts[3] ? decodeURIComponent(parts[3]) : '';

  if (c.req.method === 'GET' && !staffId) {
    const staff = await supabaseServiceRest<Array<{
      id:string; tenant_id:string; name:string; role:string; short_code:string;
      active:boolean; created_at:string;
    }>>(c.env, 'business_staff?select=id,tenant_id,name,role,short_code,active,created_at'
      + '&tenant_id=eq.' + encodeURIComponent(businessId) + '&active=eq.true&order=created_at.asc&limit=500');
    if (!staff.length) return c.json([], 200, { 'Cache-Control': 'no-store' });
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0,0,0,0);
    const ids = staff.map((member) => member.id);
    const scans = await supabaseServiceRest<Array<{staff_id:string;created_at:string}>>(c.env,
      'scans?select=staff_id,created_at&is_test=eq.false&staff_id=in.('
      + ids.map(encodeURIComponent).join(',') + ')&created_at=gte.' + encodeURIComponent(monthStart.toISOString())
      + '&order=created_at.desc&limit=10000');
    const counts = new Map<string,number>();
    for (const scan of scans) counts.set(scan.staff_id,(counts.get(scan.staff_id)||0)+1);
    return c.json(staff.map((member,index)=>({
      id:member.id,businessId:member.tenant_id,name:member.name,role:member.role,
      shortCode:member.short_code,scansThisMonth:counts.get(member.id)||0,
      rank:index+1,active:Boolean(member.active),
    })).sort((a,b)=>b.scansThisMonth-a.scansThisMonth
      || new Date(staff.find((member)=>member.id===a.id)!.created_at).getTime()
        - new Date(staff.find((member)=>member.id===b.id)!.created_at).getTime())
      .map((member,index)=>({...member,rank:index+1})),200,{'Cache-Control':'no-store'});
  }

  if (c.req.method === 'POST' && !staffId) {
    if (!canWriteBusiness(actor)) return error(c,403,'FORBIDDEN','Solo el titular puede agregar colaboradores.');
    const body = await c.req.json().catch(()=>null) as any;
    const name = typeof body?.name==='string'?body.name.trim():'';
    const role = typeof body?.role==='string'?body.role.trim():'Atención';
    if(!name||name.length>80||!role||role.length>60)
      return error(c,400,'INVALID_STAFF','Revisá el nombre y el puesto del colaborador.');
    let shortCode='';
    for(let attempt=0;attempt<8;attempt++){
      const candidate=makeShortCode();
      const [cartel,staffMatch]=await Promise.all([
        supabaseServiceRest<Array<{id:string}>>(c.env,'cartels?select=id&short_code=eq.'+candidate+'&limit=1'),
        supabaseServiceRest<Array<{id:string}>>(c.env,'business_staff?select=id&short_code=eq.'+candidate+'&limit=1'),
      ]);
      if(!cartel.length&&!staffMatch.length){shortCode=candidate;break;}
    }
    if(!shortCode)return error(c,503,'CODE_GENERATION_FAILED','No pudimos generar un enlace único. Intentá otra vez.');
    const id=crypto.randomUUID();
    try{
      const created=await supabaseServiceRest<Array<{id:string;tenant_id:string;name:string;role:string;short_code:string;active:boolean}>>(c.env,'business_staff',{
        method:'POST',headers:{Prefer:'return=representation'},
        body:JSON.stringify({id,tenant_id:businessId,name,role,short_code:shortCode,active:true}),
      });
      const row=created[0];
      if(!row)return error(c,500,'STAFF_CREATE_FAILED','No pudimos agregar al colaborador.');
      return c.json({id:row.id,businessId:row.tenant_id,name:row.name,role:row.role,shortCode:row.short_code,scansThisMonth:0,rank:1,active:Boolean(row.active)},201);
    }catch{
      return error(c,409,'STAFF_CODE_CONFLICT','El enlace acaba de ocuparse. Intentá nuevamente.');
    }
  }

  if (!staffId) return error(c,405,'METHOD_NOT_ALLOWED','Método no permitido para el equipo.');
  if (c.req.method === 'PATCH') {
    if (!canWriteBusiness(actor)) return error(c,403,'FORBIDDEN','Solo el titular puede editar colaboradores.');
    const body=await c.req.json().catch(()=>null) as any;
    const current=await supabaseServiceRest<Array<{id:string;name:string;role:string}>>(c.env,
      'business_staff?select=id,name,role&id=eq.'+encodeURIComponent(staffId)
      +'&tenant_id=eq.'+encodeURIComponent(businessId)+'&active=eq.true&limit=1');
    if(!current[0])return error(c,404,'NOT_FOUND','Colaborador no encontrado o inactivo.');
    const name=body?.name===undefined?current[0].name:(typeof body.name==='string'?body.name.trim():'');
    const role=body?.role===undefined?current[0].role:(typeof body.role==='string'?body.role.trim():'');
    if(!name||name.length>80||!role||role.length>60)return error(c,400,'INVALID_STAFF','Revisá el nombre y el puesto del colaborador.');
    const updated=await supabaseServiceRest<Array<{id:string}>>(c.env,
      'business_staff?id=eq.'+encodeURIComponent(staffId)+'&tenant_id=eq.'+encodeURIComponent(businessId)+'&active=eq.true',{
        method:'PATCH',headers:{Prefer:'return=representation'},
        body:JSON.stringify({name,role,updated_at:new Date().toISOString()}),
      });
    if(!updated[0])return error(c,404,'NOT_FOUND','Colaborador no encontrado o inactivo.');
    return c.json({id:staffId,businessId,name,role});
  }
  if (c.req.method === 'DELETE') {
    if (!canWriteBusiness(actor)) return error(c,403,'FORBIDDEN','Solo el titular puede quitar colaboradores.');
    const updated=await supabaseServiceRest<Array<{id:string}>>(c.env,
      'business_staff?id=eq.'+encodeURIComponent(staffId)+'&tenant_id=eq.'+encodeURIComponent(businessId)+'&active=eq.true',{
        method:'PATCH',headers:{Prefer:'return=representation'},
        body:JSON.stringify({active:false,updated_at:new Date().toISOString()}),
      });
    if(!updated[0])return error(c,404,'NOT_FOUND','Colaborador no encontrado o ya inactivo.');
    return c.json({success:true});
  }
  return error(c,405,'METHOD_NOT_ALLOWED','Método no permitido para este colaborador.');
}

async function handleManufacturerStands(c: any) {
  if (c.env.SUPABASE_AUTH_ENABLED !== 'true') return error(c, 503, 'SUPABASE_AUTH_NOT_ENABLED', 'La autenticación nueva todavía no está habilitada.');
  const actor = await resolveSupabaseRouteActor(c);
  if (!actor) return error(c, 401, 'UNAUTHENTICATED', 'Iniciá sesión para continuar.');
  if (!canReadManufacturer(actor)) return error(c, 403, 'FORBIDDEN', 'No tenés permisos para ver los carteles de este fabricante.');
  const rows = await supabaseServiceRest<CartelRow[]>(c.env,
    'cartels?select=*&manufacturer_id=eq.' + encodeURIComponent(actor.identity.activeTenantId)
      + '&status=not.in.(trash,replaced)&order=created_at.desc&limit=1000');
  // Manufacturer dashboards receive poster metadata only, never business scan analytics.
  return c.json(rows.map((row) => mapCartel(row)), 200, { 'Cache-Control': 'no-store' });
}

async function writePublicScan(c: any, cartelId: string, channel: 'nfc' | 'qr' | 'unknown', staffId?: string) {
  const write = supabaseServiceRest(c.env, 'rpc/record_cartel_scan', {
    method: 'POST',
    body: JSON.stringify({
      p_scan_id: crypto.randomUUID(), p_cartel_id: cartelId,
      p_channel: channel, p_staff_id: staffId || null,
    }),
  }).catch(() => undefined);
  if (c.executionCtx?.waitUntil) c.executionCtx.waitUntil(write);
  else await write;
}

async function redirectWithSupabase(c: any, shortCode: string) {
  if (!/^[A-Za-z0-9_-]{4,32}$/.test(shortCode)) return c.text('Cartel no encontrado', 404);
  const via = new URL(c.req.url).searchParams.get('via');
  const channel: 'nfc' | 'qr' | 'unknown' = via === 'nfc' ? 'nfc' : via === 'qr' ? 'qr' : 'unknown';

  const staffRows = await supabaseServiceRest<Array<{ id: string; tenant_id: string }>>(c.env,
    'business_staff?select=id,tenant_id&short_code=eq.' + encodeURIComponent(shortCode) + '&active=eq.true&limit=1');
  if (staffRows[0]) {
    const staff = staffRows[0];
    const cartels = await supabaseServiceRest<CartelRow[]>(c.env,
      'cartels?select=*&business_id=eq.' + encodeURIComponent(staff.tenant_id)
        + '&status=eq.active&order=created_at.desc&limit=100');
    const cartel = cartels.find((row) => (row.qr_enabled || row.nfc_enabled) && validGoogleDestination(row.target_url));
    if (!cartel) return c.text('Cartel no encontrado', 404);
    await writePublicScan(c, cartel.id, 'qr', staff.id);
    return new Response(null, { status: 302, headers: { Location: cartel.target_url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  }

  const rows = await supabaseServiceRest<CartelRow[]>(c.env,
    'cartels?select=*&short_code=eq.' + encodeURIComponent(shortCode) + '&status=eq.active&limit=1');
  const cartel = rows[0];
  if (!cartel || !validGoogleDestination(cartel.target_url)
    || (channel === 'nfc' && !cartel.nfc_enabled)
    || (channel === 'qr' && !cartel.qr_enabled)
    || (channel === 'unknown' && !cartel.nfc_enabled && !cartel.qr_enabled)) {
    return c.text('Cartel no encontrado', 404);
  }
  await writePublicScan(c, cartel.id, channel);
  return new Response(null, { status: 302, headers: { Location: cartel.target_url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

export function registerSupabaseReviewsRoutes<T extends ReviewsEnv>(app: Hono<{ Bindings: T }>) {
  const businessHandler = async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET' || c.req.method === 'POST' || c.req.method === 'PATCH') return handleBusinessStands(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  };
  app.use('/api/business/stands', businessHandler);
  app.use('/api/business/stands/*', businessHandler);

  const staffHandler = async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (['GET','POST','PATCH','DELETE'].includes(c.req.method)) return handleBusinessStaff(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta operación todavía no está migrada a Supabase.');
  };
  app.use('/api/business/staff', staffHandler);
  app.use('/api/business/staff/*', staffHandler);

  app.use('/api/business/summary', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET') return handleBusinessSummary(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  });

  app.use('/api/manufacturer/summary', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET') return handleManufacturerSummary(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  });

  const staffHandler = async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (['GET', 'POST', 'PATCH', 'DELETE'].includes(c.req.method)) return handleBusinessStaff(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  };
  app.use('/api/business/staff', staffHandler);
  app.use('/api/business/staff/*', staffHandler);

  app.use('/api/business/alerts', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET' || c.req.method === 'PATCH') return handleBusinessAlerts(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  });

  app.use('/api/business/reports', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET') return handleBusinessReports(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  });
  app.use('/api/business/reports/*', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET' || c.req.method === 'PATCH') return handleBusinessReports(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  });

  app.use('/api/manufacturer/stands', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    if (c.req.method === 'GET') return handleManufacturerStands(c);
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta ruta todavía no está disponible en el nuevo sistema.');
  });

  app.use('/r/:shortCode', async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    return redirectWithSupabase(c, c.req.param('shortCode'));
  });

  app.use('/:shortCode', async (c: any, next: any) => {
    if (!enabled(c.env) || new URL(c.req.url).hostname !== 'r.tabora.ar') return next();
    return redirectWithSupabase(c, c.req.param('shortCode'));
  });

  // Once Supabase Reviews is enabled, unknown business/manufacturer APIs must
  // fail closed instead of silently falling through to the legacy D1 handlers.
  const failClosed = async (c: any, next: any) => {
    if (!enabled(c.env)) return next();
    return error(c, 503, 'SUPABASE_REVIEWS_ROUTE_NOT_READY', 'Esta operación todavía no está migrada a Supabase.');
  };
  app.use('/api/business', failClosed);
  app.use('/api/business/*', failClosed);
  app.use('/api/manufacturer', failClosed);
  app.use('/api/manufacturer/*', failClosed);
}
