// Behavioural tests for the Supabase-backed Worker routes. The Worker code runs
// for real (bundled with esbuild); only Supabase's HTTP API is replaced by an
// in-memory fake that records every request, so we can check authorization and
// tenant scoping without a live project.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'tabora-worker-tests-'));
const outFile = join(outDir, 'app.mjs');
await build({
  stdin: {
    contents: `
      import { Hono } from 'hono';
      import { registerSupabaseAuthRoutes } from './worker/supabase-auth';
      import { registerSupabaseReviewsRoutes } from './worker/supabase-reviews';
      export { sealSupabaseSession } from './worker/supabase-auth-session';
      export const app = new Hono();
      registerSupabaseAuthRoutes(app);
      registerSupabaseReviewsRoutes(app);
      app.all('*', (c) => c.text('legacy', 299));
    `,
    resolveDir: root, loader: 'ts',
  },
  bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'],
  outfile: outFile, logLevel: 'error',
});
const { app, sealSupabaseSession } = await import(pathToFileURL(outFile).href);
rmSync(outDir, { recursive: true, force: true });

const env = {
  SUPABASE_URL: 'https://fake.supabase.test',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  SUPABASE_SESSION_SECRET: 'x'.repeat(48),
  SUPABASE_AUTH_ENABLED: 'true',
  SUPABASE_REVIEWS_ENABLED: 'true',
};

// ---- Fake Supabase --------------------------------------------------------
const U = (n) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const db = {
  tenants: [
    { id: 'biz-a', type: 'business', name: 'Café A', slug: 'cafe-a', contact_email: 'a@x.test', phone: null, status: 'active', plan: 'free', review_url: null, brand_color: null, brand_logo: null, manufacturer_id: 'mfr-1', address: null, category: null, city: null, website: null, created_at: '2026-01-01T00:00:00Z' },
    { id: 'biz-b', type: 'business', name: 'Kiosco B', slug: 'kiosco-b', contact_email: 'b@x.test', phone: '1122334455', status: 'active', plan: 'free', review_url: null, brand_color: null, brand_logo: null, manufacturer_id: null, address: null, category: null, city: null, website: null, created_at: '2026-01-02T00:00:00Z' },
    { id: 'mfr-1', type: 'manufacturer', name: 'Carteles SA', slug: 'carteles', contact_email: 'm@x.test', phone: null, status: 'active', plan: 'pro', review_url: null, brand_color: '#112233', brand_logo: null, manufacturer_id: null, address: null, category: null, city: null, website: null, created_at: '2026-01-01T00:00:00Z' },
    { id: 'mfr-2', type: 'manufacturer', name: 'Otra', slug: 'otra', contact_email: 'o@x.test', phone: null, status: 'active', plan: 'free', review_url: null, brand_color: null, brand_logo: null, manufacturer_id: null, address: null, category: null, city: null, website: null, created_at: '2026-01-01T00:00:00Z' },
  ],
  profiles: [
    [1, 'owner-a@x.test', 'Owner A'], [2, 'staff-a@x.test', 'Staff A'], [3, 'admin@x.test', 'Admin'],
    [4, 'mstaff@x.test', 'Mfr Staff'], [5, 'viewer@x.test', 'Viewer'], [6, 'other@x.test', 'Other Admin'],
  ].map(([n, email, name]) => ({ id: U(n), email, display_name: name, has_seen_onboarding: true, email_verified_at: '2026-01-01T00:00:00Z' })),
  memberships: [
    { user_id: U(1), tenant_id: 'biz-a', role: 'business_owner', created_at: '2026-01-01T00:00:00Z' },
    { user_id: U(2), tenant_id: 'biz-a', role: 'business_staff', created_at: '2026-01-01T00:00:00Z' },
    { user_id: U(3), tenant_id: 'mfr-1', role: 'manufacturer_admin', created_at: '2026-01-01T00:00:00Z' },
    { user_id: U(4), tenant_id: 'mfr-1', role: 'manufacturer_staff', created_at: '2026-01-02T00:00:00Z' },
    { user_id: U(5), tenant_id: 'mfr-1', role: 'manufacturer_viewer', created_at: '2026-01-03T00:00:00Z' },
    { user_id: U(6), tenant_id: 'mfr-2', role: 'manufacturer_admin', created_at: '2026-01-01T00:00:00Z' },
  ],
  dismissals: [],
  staff: [
    { id: 'st-1', tenant_id: 'biz-a', name: 'Lucía', role: 'Atención', short_code: 'lucia01', active: true },
    { id: 'st-2', tenant_id: 'biz-b', name: 'Sin destino', role: 'Atención', short_code: 'nodest1', active: true },
  ],
  cartels: [
    { id: 'c-a1', tenant_id: 'biz-a', business_id: 'biz-a', manufacturer_id: 'mfr-1', short_code: 'cartela', name: 'Mostrador', location_description: null, target_url: 'https://g.page/cafe-a-cartel', status: 'active', nfc_enabled: true, qr_enabled: true, lineage_id: 'c-a1', replaced_by_cartel_id: null, replaced_cartel_id: null, replacement_reason: null, deleted_at: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  ],
  scans: [],
  overview: {
    'mfr-1': [
      { id: 'biz-a', name: 'Café A', slug: 'cafe-a', contact_email: 'a@x.test', phone: null, status: 'active', plan: 'free', created_at: '2026-01-01T00:00:00Z', carteles_count: 2, last_scan_at: null, dismissed_at: null },
    ],
  },
};
const calls = [];

function json(body, status = 200) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function eq(params, key) { const v = params.get(key); return v && v.startsWith('eq.') ? v.slice(3) : undefined; }
function inList(params, key) {
  const v = params.get(key);
  if (!v || !v.startsWith('in.(')) return undefined;
  return v.slice(4, -1).split(',').map((item) => item.replace(/^"|"$/g, ''));
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : undefined;
  const headers = new Headers(init.headers);
  const path = url.pathname.replace(/^\/rest\/v1\//, '');
  calls.push({ method, path, params: url.searchParams, body });
  assert.equal(url.origin, env.SUPABASE_URL, 'Worker must only talk to the configured Supabase origin');

  if (url.pathname === '/auth/v1/user') {
    const token = headers.get('Authorization').replace('Bearer ', '');
    const profile = db.profiles.find((item) => 'token-' + item.id === token);
    return profile ? json({ id: profile.id, email: profile.email }) : json({ code: 'bad_jwt' }, 401);
  }
  assert.equal(headers.get('apikey'), 'service-key', 'data calls in these routes use the service role server-side');
  const p = url.searchParams;

  if (path === 'profiles') {
    const ids = inList(p, 'id') || [eq(p, 'id')];
    return json(db.profiles.filter((row) => ids.includes(row.id)));
  }
  if (path === 'memberships' && method === 'GET') {
    let rows = db.memberships;
    if (eq(p, 'user_id')) rows = rows.filter((row) => row.user_id === eq(p, 'user_id'));
    if (eq(p, 'tenant_id')) rows = rows.filter((row) => row.tenant_id === eq(p, 'tenant_id'));
    if (inList(p, 'role')) rows = rows.filter((row) => inList(p, 'role').includes(row.role));
    return json(rows);
  }
  if (path === 'memberships' && method === 'DELETE') {
    const roles = inList(p, 'role');
    const removed = db.memberships.filter((row) => row.user_id === eq(p, 'user_id') && row.tenant_id === eq(p, 'tenant_id') && (!roles || roles.includes(row.role)));
    db.memberships = db.memberships.filter((row) => !removed.includes(row));
    return json(removed.map((row) => ({ user_id: row.user_id })));
  }
  if (path === 'tenants') {
    let rows = db.tenants;
    if (eq(p, 'id')) rows = rows.filter((row) => row.id === eq(p, 'id'));
    if (inList(p, 'id')) rows = rows.filter((row) => inList(p, 'id').includes(row.id));
    if (eq(p, 'type')) rows = rows.filter((row) => row.type === eq(p, 'type'));
    if (eq(p, 'status')) rows = rows.filter((row) => row.status === eq(p, 'status'));
    if (method === 'PATCH') { rows.forEach((row) => Object.assign(row, body)); return json(rows); }
    return json(rows);
  }
  if (path === 'rpc/update_business_profile') {
    const row = db.tenants.find((item) => item.id === body.p_business_id && item.type === 'business');
    if (!row) return json({ code: 'P0002', message: 'BUSINESS_NOT_FOUND' }, 404);
    Object.assign(row, { name: body.p_name, phone: body.p_phone || null, review_url: body.p_review_url || null, website: body.p_website || null });
    return json(row);
  }
  if (path === 'rpc/manufacturer_business_overview') {
    return json((db.overview[body.p_manufacturer_id] || []).map((row) => ({
      ...row, dismissed_at: db.dismissals.find((d) => d.manufacturer_id === body.p_manufacturer_id && d.business_id === row.id)?.dismissed_at || null,
    })));
  }
  if (path === 'rpc/record_staff_scan') {
    const staff = db.staff.find((row) => row.short_code === body.p_short_code && row.active);
    if (!staff) return json(null);
    const tenant = db.tenants.find((row) => row.id === staff.tenant_id);
    const target = tenant.review_url || db.cartels.find((row) => row.business_id === staff.tenant_id && row.status === 'active')?.target_url;
    if (!target) return json({ code: 'P0002', message: 'STAFF_DESTINATION_NOT_CONFIGURED' }, 404);
    db.scans.push({ id: body.p_scan_id, business_id: staff.tenant_id, cartel_id: null, staff_id: staff.id, channel: body.p_channel, is_test: false, created_at: new Date().toISOString() });
    return json({ target_url: target, staff_id: staff.id, business_id: staff.tenant_id });
  }
  if (path === 'rpc/record_cartel_scan') {
    const cartel = db.cartels.find((row) => row.id === body.p_cartel_id);
    db.scans.push({ id: body.p_scan_id, business_id: cartel.business_id, cartel_id: cartel.id, staff_id: body.p_staff_id, channel: body.p_channel, is_test: false, created_at: new Date().toISOString() });
    return json({});
  }
  if (path === 'cartels' && method === 'GET') {
    let rows = db.cartels;
    if (eq(p, 'short_code')) rows = rows.filter((row) => row.short_code === eq(p, 'short_code'));
    if (eq(p, 'business_id')) rows = rows.filter((row) => row.business_id === eq(p, 'business_id'));
    if (eq(p, 'status')) rows = rows.filter((row) => row.status === eq(p, 'status'));
    return json(rows);
  }
  if (path === 'business_staff' && method === 'GET') {
    let rows = db.staff;
    if (eq(p, 'short_code')) rows = rows.filter((row) => row.short_code === eq(p, 'short_code'));
    if (eq(p, 'tenant_id')) rows = rows.filter((row) => row.tenant_id === eq(p, 'tenant_id'));
    return json(rows);
  }
  if (path === 'business_staff' && method === 'POST') {
    db.staff.push(body);
    return json([body], 201);
  }
  if (path === 'scans' && method === 'GET') {
    assert.ok(eq(p, 'business_id'), 'business metrics read scans by business');
    return json(db.scans.filter((row) => row.business_id === eq(p, 'business_id') && !row.is_test));
  }
  if (path === 'tenant_invitations' && method === 'POST') {
    db.invitations = [...(db.invitations || []), body];
    // Real PostgREST: 201 with an empty body for Prefer: return=minimal.
    return new Response(null, { status: 201 });
  }
  if (path === 'manufacturer_risk_dismissals' && method === 'POST') {
    db.dismissals.push(body);
    return new Response(null, { status: 201 });
  }
  throw new Error(`Unexpected Supabase call: ${method} ${url.pathname}${url.search}`);
};

// ---- Helpers --------------------------------------------------------------
async function cookieFor(n, activeTenantId) {
  const sealed = await sealSupabaseSession(env, {
    accessToken: 'token-' + U(n), refreshToken: 'r', expiresAt: Math.floor(Date.now() / 1000) + 3600,
    userId: U(n), ...(activeTenantId ? { activeTenantId } : {}),
  });
  return `tabora_session=${encodeURIComponent(sealed)}`;
}
async function call(method, path, { as, body } = {}) {
  calls.length = 0;
  const headers = { Origin: 'https://reviews.test' };
  if (as) headers.Cookie = await cookieFor(as);
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await app.fetch(new Request('https://reviews.test' + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { waitUntil() {} });
  const text = await response.text();
  let data; try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
  return { status: response.status, data };
}
let passed = 0;
async function test(label, fn) {
  await fn();
  passed += 1;
  console.log('ok -', label);
}

// ---- Business profile -----------------------------------------------------
await test('profile requires a session', async () => {
  const res = await call('PATCH', '/api/business/profile/biz-a', { body: { name: 'X' } });
  assert.equal(res.status, 401);
});
await test('owner updates own profile and syncs cartels when reviewUrl changes', async () => {
  const res = await call('PATCH', '/api/business/profile/biz-a', { as: 1, body: { name: 'Café A2', reviewUrl: 'https://g.page/cafe-a' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.name, 'Café A2');
  const rpc = calls.find((item) => item.path === 'rpc/update_business_profile');
  assert.equal(rpc.body.p_business_id, 'biz-a');
  assert.equal(rpc.body.p_sync_cartels, true);
});
await test('editing only the name does not resync cartels', async () => {
  await call('PATCH', '/api/business/profile/biz-a', { as: 1, body: { name: 'Café A3' } });
  assert.equal(calls.find((item) => item.path === 'rpc/update_business_profile').body.p_sync_cartels, false);
});
await test('owner cannot edit another business', async () => {
  const res = await call('PATCH', '/api/business/profile/biz-b', { as: 1, body: { name: 'Hack' } });
  assert.equal(res.status, 403);
  assert.ok(!calls.some((item) => item.path === 'rpc/update_business_profile'));
});
await test('business staff cannot edit the profile', async () => {
  assert.equal((await call('PATCH', '/api/business/profile/biz-a', { as: 2, body: { name: 'X Y' } })).status, 403);
});
await test('manufacturers cannot edit a business profile', async () => {
  assert.equal((await call('PATCH', '/api/business/profile/biz-a', { as: 3, body: { name: 'X Y' } })).status, 403);
});
await test('non-Google review URLs are rejected', async () => {
  const res = await call('PATCH', '/api/business/profile/biz-a', { as: 1, body: { reviewUrl: 'https://evil.test/x' } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'INVALID_REVIEW_URL');
});
await test('non-HTTPS websites are rejected', async () => {
  assert.equal((await call('PATCH', '/api/business/profile/biz-a', { as: 1, body: { website: 'http://x.test' } })).data.error.code, 'INVALID_WEBSITE');
});

// ---- Manufacturer brand ---------------------------------------------------
await test('manufacturer admin updates the brand of the active tenant only', async () => {
  const res = await call('PATCH', '/api/manufacturer/brand', { as: 3, body: { name: 'Carteles Nuevos', brandColor: '#aabbcc' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.brandColor, '#aabbcc');
  const patch = calls.find((item) => item.path === 'tenants' && item.method === 'PATCH');
  assert.equal(eq(patch.params, 'id'), 'mfr-1');
  assert.deepEqual(Object.keys(patch.body).sort(), ['brand_color', 'brand_logo', 'name', 'updated_at']);
});
await test('manufacturer staff and viewers cannot edit the brand', async () => {
  assert.equal((await call('PATCH', '/api/manufacturer/brand', { as: 4, body: { name: 'X Y' } })).status, 403);
  assert.equal((await call('PATCH', '/api/manufacturer/brand', { as: 5, body: { name: 'X Y' } })).status, 403);
});
await test('brand rejects invalid colors and non-image logos', async () => {
  assert.equal((await call('PATCH', '/api/manufacturer/brand', { as: 3, body: { brandColor: 'red' } })).status, 400);
  assert.equal((await call('PATCH', '/api/manufacturer/brand', { as: 3, body: { brandLogo: 'data:text/html;base64,AAAA' } })).status, 400);
});

// ---- Manufacturer businesses ----------------------------------------------
await test('business list is scoped to the session manufacturer, ignoring query params', async () => {
  const res = await call('GET', '/api/manufacturer/businesses?manufacturerId=mfr-2', { as: 5 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.map((row) => row.id), ['biz-a']);
  assert.equal(calls.find((item) => item.path === 'rpc/manufacturer_business_overview').body.p_manufacturer_id, 'mfr-1');
  assert.equal('lastScanAt' in res.data[0], false, 'list does not expose scan activity');
});
await test('businesses cannot read the manufacturer network', async () => {
  assert.equal((await call('GET', '/api/manufacturer/businesses', { as: 1 })).status, 403);
});
await test('business detail only resolves inside the network', async () => {
  assert.equal((await call('GET', '/api/manufacturer/businesses/biz-a', { as: 3 })).status, 200);
  assert.equal((await call('GET', '/api/manufacturer/businesses/biz-b', { as: 3 })).status, 404);
});
await test('at-risk lists inactive businesses for pro manufacturers', async () => {
  const res = await call('GET', '/api/manufacturer/businesses/at-risk', { as: 3 });
  assert.equal(res.status, 200);
  assert.equal(res.data.length, 1);
  assert.equal(res.data[0].business.id, 'biz-a');
  assert.equal(res.data[0].daysWithoutScans, null);
});
await test('at-risk is empty on the free plan', async () => {
  const res = await call('GET', '/api/manufacturer/businesses/at-risk', { as: 6 });
  assert.deepEqual(res.data, []);
});
await test('viewers cannot dismiss risk alerts', async () => {
  assert.equal((await call('POST', '/api/manufacturer/businesses/biz-a/dismiss-risk', { as: 5, body: {} })).status, 403);
});
await test('dismissing a business outside the network is rejected', async () => {
  assert.equal((await call('POST', '/api/manufacturer/businesses/biz-b/dismiss-risk', { as: 4, body: {} })).status, 404);
  assert.equal(db.dismissals.length, 0);
});
await test('dismissing hides the business until a new scan', async () => {
  assert.equal((await call('POST', '/api/manufacturer/businesses/biz-a/dismiss-risk', { as: 4, body: { manufacturerId: 'mfr-2' } })).status, 204);
  assert.equal(db.dismissals[0].manufacturer_id, 'mfr-1');
  assert.deepEqual((await call('GET', '/api/manufacturer/businesses/at-risk', { as: 3 })).data, []);
});
await test('malformed business ids never reach PostgREST filters', async () => {
  assert.equal((await call('GET', '/api/manufacturer/businesses/a,b)', { as: 3 })).status, 404);
});
await test('unmigrated business operations still fail closed', async () => {
  const res = await call('POST', '/api/manufacturer/businesses', { as: 3, body: {} });
  assert.equal(res.status, 503);
});

// ---- Manufacturer users ---------------------------------------------------
await test('admin lists only the members of the active manufacturer', async () => {
  const res = await call('GET', '/api/manufacturer/users', { as: 3 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.map((row) => [row.email, row.role]), [
    ['admin@x.test', 'owner'], ['mstaff@x.test', 'admin'], ['viewer@x.test', 'viewer'],
  ]);
});
await test('non-admins cannot list or remove manufacturer members', async () => {
  assert.equal((await call('GET', '/api/manufacturer/users', { as: 4 })).status, 403);
  assert.equal((await call('DELETE', `/api/manufacturer/users/${U(5)}`, { as: 4 })).status, 403);
});
await test('admin cannot remove themselves', async () => {
  assert.equal((await call('DELETE', `/api/manufacturer/users/${U(3)}`, { as: 3 })).status, 400);
});
await test('admin cannot remove members of another manufacturer', async () => {
  assert.equal((await call('DELETE', `/api/manufacturer/users/${U(6)}`, { as: 3 })).status, 404);
  assert.ok(db.memberships.some((row) => row.user_id === U(6)));
});
await test('admin removes a viewer from the active manufacturer', async () => {
  assert.equal((await call('DELETE', `/api/manufacturer/users/${U(5)}`, { as: 3 })).status, 200);
  assert.ok(!db.memberships.some((row) => row.user_id === U(5)));
});
await test('team invitations keep their own handler', async () => {
  const res = await call('DELETE', '/api/manufacturer/users/invitations', { as: 3 });
  assert.notEqual(res.data?.error?.code, 'INVALID_MEMBER');
});

// ---- Staff affiliates (D3) ----------------------------------------------
async function redirect(path) {
  calls.length = 0;
  const response = await app.fetch(new Request('https://reviews.test' + path), env, { waitUntil(promise) { return promise; } });
  return { status: response.status, location: response.headers.get('Location') };
}
await test('a staff QR redirects to the business review URL and credits the staff member', async () => {
  db.tenants.find((row) => row.id === 'biz-a').review_url = 'https://g.page/cafe-a';
  const res = await redirect('/r/lucia01');
  assert.equal(res.status, 302);
  assert.equal(res.location, 'https://g.page/cafe-a');
  const scan = db.scans.at(-1);
  assert.deepEqual([scan.staff_id, scan.cartel_id, scan.business_id, scan.channel], ['st-1', null, 'biz-a', 'qr']);
  assert.ok(!calls.some((item) => item.path === 'rpc/record_cartel_scan'), 'no cartel is credited');
});
await test('a staff code without any destination answers 404', async () => {
  assert.equal((await redirect('/r/nodest1')).status, 404);
});
await test('cartel codes still go through the cartel path', async () => {
  const res = await redirect('/r/cartela?via=nfc');
  assert.equal(res.status, 302);
  assert.equal(res.location, 'https://g.page/cafe-a-cartel');
  assert.equal(db.scans.at(-1).cartel_id, 'c-a1');
});
await test('creating a collaborator only needs a name', async () => {
  const res = await call('POST', '/api/business/staff', { as: 1, body: { name: 'Sofía' } });
  assert.equal(res.status, 201);
  assert.equal(res.data.role, 'Atención');
  assert.match(res.data.shortCode, /^[a-z2-9]{7}$/);
  assert.equal(db.staff.at(-1).tenant_id, 'biz-a');
});
await test('collaborators cannot create other collaborators', async () => {
  assert.equal((await call('POST', '/api/business/staff', { as: 2, body: { name: 'Otro' } })).status, 403);
});
await test('business metrics include affiliate scans without inflating cartels', async () => {
  const res = await call('GET', '/api/business/summary?range=7d', { as: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.data.totalScans, 2);
  assert.equal(res.data.staffScans, 1);
  assert.deepEqual(res.data.topCarteles.map((row) => [row.cartelId, row.scans]), [['c-a1', 1]]);
  const staffRecent = res.data.recentScans.find((row) => row.staffId === 'st-1');
  assert.equal(staffRecent.staffName, 'Lucía');
});

// ---- Invitations (regression: empty 201 bodies from return=minimal) -------
await test('manufacturer creates a business invitation scoped to its tenant', async () => {
  const res = await call('POST', '/api/manufacturer/business-invitations', { as: 4, body: {} });
  assert.equal(res.status, 201);
  assert.match(res.data.inviteUrl, /\/invitacion\/[A-Za-z0-9_-]{40,50}$/);
  const stored = db.invitations.at(-1);
  assert.equal(stored.tenant_id, 'mfr-1');
  assert.equal(stored.role, 'business_owner');
  assert.ok(!JSON.stringify(stored).includes(res.data.inviteUrl.split('/').pop()), 'only the token hash is stored');
});
await test('business owner creates a staff invitation; staff cannot', async () => {
  assert.equal((await call('POST', '/api/business/users/invitations', { as: 1, body: { expiresInHours: 24 } })).status, 201);
  assert.equal(db.invitations.at(-1).role, 'business_staff');
  assert.equal((await call('POST', '/api/business/users/invitations', { as: 2, body: { expiresInHours: 24 } })).status, 403);
});
await test('manufacturer admin can invite staff or viewers but never owners', async () => {
  assert.equal((await call('POST', '/api/manufacturer/users/invitations', { as: 3, body: { role: 'manufacturer_viewer', expiresInHours: 72 } })).status, 201);
  assert.equal((await call('POST', '/api/manufacturer/users/invitations', { as: 3, body: { role: 'manufacturer_admin', expiresInHours: 72 } })).status, 400);
});

console.log(`Supabase Worker tests passed: ${passed}`);
