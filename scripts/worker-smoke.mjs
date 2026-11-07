import assert from 'node:assert/strict';
import { createHash, randomBytes, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const loginSource = readFileSync(new URL('../src/features/auth/LoginView.tsx', import.meta.url), 'utf8');
const registerSource = readFileSync(new URL('../src/features/auth/RegisterView.tsx', import.meta.url), 'utf8');
assert.equal(registerSource.includes('&pass='), false, 'Registration must never put passwords in navigation URLs.');
assert.equal(loginSource.includes("searchParams.get('pass')"), false, 'Login must never preload passwords from URLs.');
assert.equal(loginSource.includes("searchParams.has('pass')"), true, 'Legacy URLs containing passwords must be sanitized.');

const baseUrl = 'http://127.0.0.1:8787';
const targetUrl = 'https://search.google.com/local/writereview?placeid=QA_SMOKE_TEST';
const shortCode = 'qaQR01';
const ownerToken = randomBytes(32).toString('base64url');
const staffToken = randomBytes(32).toString('base64url');
const otherToken = randomBytes(32).toString('base64url');
const adminToken = randomBytes(32).toString('base64url');
const manufacturerToken = randomBytes(32).toString('base64url');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const legacyPassword = 'Legacy-Password-For-QA-123';
const legacySalt = randomBytes(16);
const legacyKey = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(legacyPassword), 'PBKDF2', false, ['deriveBits']);
const legacyBits = await webcrypto.subtle.deriveBits(
  { name: 'PBKDF2', hash: 'SHA-256', salt: legacySalt, iterations: 120000 },
  legacyKey,
  256,
);
const legacyPasswordHash = ['pbkdf2', '120000', legacySalt.toString('base64'), Buffer.from(legacyBits).toString('base64')].join(String.fromCharCode(36));
function wrangler(args) {
  return execFileSync('npx', ['wrangler', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForWorker() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(baseUrl + '/healthz');
      if (response.status === 200) return;
    } catch {
      // Wrangler is still starting.
    }
    await delay(500);
  }
  throw new Error('El Worker local no respondió en /healthz.');
}

function queryHasPass(sql) {
  const output = wrangler([
    'd1', 'execute', 'tabora-reviews-db', '--local', '--command', sql,
  ]);
  assert.match(output, /PASS/, 'La consulta D1 no devolvió PASS: ' + output);
}

function sessionHeaders(token, write = false) {
  return {
    Cookie: 'tabora_session=' + token,
    ...(write ? { Origin: baseUrl, 'Content-Type': 'application/json' } : {}),
  };
}

wrangler(['d1', 'migrations', 'apply', 'tabora-reviews-db', '--local']);
wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES " +
    "('qa-smoke-tenant', 'business', 'QA Smoke', 'qa-smoke', 'owner@example.test', 'active'), " +
    "('qa-other-tenant', 'business', 'QA Other', 'qa-other', 'other@example.test', 'active'), " +
    "('qa-manufacturer', 'manufacturer', 'QA Manufacturer', 'qa-manufacturer', 'factory@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES " +
    "('qa-owner', 'owner@example.test', 'QA Owner', NULL, datetime('now'), 'active'), " +
    "('qa-staff', 'staff@example.test', 'QA Staff', NULL, datetime('now'), 'active'), " +
    "('qa-other-owner', 'other@example.test', 'QA Other Owner', NULL, datetime('now'), 'active'), " +
     "('qa-manufacturer-user', 'factory@example.test', 'QA Manufacturer User', NULL, datetime('now'), 'active'), " +
    "('qa-legacy-password-user', 'legacy-password@example.test', 'QA Legacy Password', '" + legacyPasswordHash + "', datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES " +
    "('qa-owner', 'qa-smoke-tenant', 'business_owner'), " +
    "('qa-staff', 'qa-smoke-tenant', 'business_staff'), " +
    "('qa-other-owner', 'qa-other-tenant', 'business_owner'), " +
     "('qa-manufacturer-user', 'qa-manufacturer', 'manufacturer_admin'), " +
    "('qa-legacy-password-user', 'qa-other-tenant', 'business_owner'); " +
  "INSERT INTO sessions (id_hash, user_id, expires_at) VALUES " +
    "('" + hash(ownerToken) + "', 'qa-owner', datetime('now', '+1 hour')), " +
    "('" + hash(staffToken) + "', 'qa-staff', datetime('now', '+1 hour')), " +
    "('" + hash(otherToken) + "', 'qa-other-owner', datetime('now', '+1 hour')), " +
   "('" + hash(manufacturerToken) + "', 'qa-manufacturer-user', datetime('now', '+1 hour')); " +
  "INSERT INTO cartels (id, tenant_id, business_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
    "VALUES ('qa-smoke-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', '" + shortCode + "', 'QA Smoke Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-smoke-cartel'); " +
   "UPDATE tenants SET manufacturer_id = 'qa-manufacturer' WHERE id = 'qa-smoke-tenant'; " +
  "INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
   "VALUES ('qa-mfg-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', 'qa-manufacturer', 'qaMFG01', 'QA Manufacturer Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-mfg-cartel');",
]);

wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES ('qa-platform-tenant', 'platform', 'QA Platform', 'qa-platform', 'admin@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES ('qa-platform-admin', 'admin@example.test', 'QA Platform Admin', NULL, datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES ('qa-platform-admin', 'qa-platform-tenant', 'platform_admin'); " +
  "INSERT INTO sessions (id_hash, user_id, expires_at) VALUES ('" + hash(adminToken) + "', 'qa-platform-admin', datetime('now', '+1 hour'));",
]);

const worker = spawn('npx', [
  'wrangler', 'dev', '--local', '--var', 'COOKIE_INSECURE:1',
  '--ip', '127.0.0.1', '--port', '8787',
], { stdio: 'ignore' });

try {
  await waitForWorker();

  const health = await fetch(baseUrl + '/healthz');
  assert.equal(health.status, 200, 'Health check should succeed with local D1.');

  const legacyPasswordLogin = await fetch(baseUrl + '/api/auth/login-credentials', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'legacy-password@example.test', pass: legacyPassword }),
  });
  assert.equal(legacyPasswordLogin.status, 200, 'Legacy PBKDF2 password hashes must remain compatible during upgrade.');
  queryHasPass("SELECT CASE WHEN substr(password_hash, 1, 14) = 'pbkdf2' || char(36) || '600000' || char(36) THEN 'PASS' ELSE 'FAIL' END FROM users WHERE id = 'qa-legacy-password-user';");

  const unauthenticated = await fetch(baseUrl + '/api/business/stands');
  assert.equal(unauthenticated.status, 403, 'Business API must reject unauthenticated requests.');

  const csrf = await fetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(csrf.status, 403, 'Write APIs must reject requests without a same-origin Origin header.');

  const weakPasswordRegistration = await fetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      name: 'QA Weak Password',
      email: 'weak-password@example.test',
      password: '12345678901234',
      whatsapp: '1155555555',
      activity: 'negocio',
    }),
  });
  assert.equal(weakPasswordRegistration.status, 400, 'Registration must reject passwords shorter than 15 characters.');

  const invalidRegistration = await fetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({}),
  });
  assert.equal(invalidRegistration.status, 400, 'Registration must validate input before creating an account.');

  const directLogin = await fetch(baseUrl + '/api/auth/login-direct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ email: 'owner@example.test', role: 'business_owner' }),
  });
  assert.equal(directLogin.status, 403, 'Demo direct login must remain disabled.');


  const manufacturerSummary = await fetch(baseUrl + '/api/manufacturer/summary', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerSummary.status, 200, 'Manufacturer admin may read its summary.');
  const manufacturerStats = await manufacturerSummary.json();
  assert.equal(manufacturerStats.businessesCount, 1, 'Manufacturer summary counts only linked businesses.');
  assert.equal(manufacturerStats.activeCartelesCount, 1, 'Manufacturer summary counts only its active cartels.');
  assert.equal(manufacturerStats.mrr, null, 'Manufacturer MRR must remain unavailable until billing data exists.');

  const manufacturerBusinesses = await fetch(baseUrl + '/api/manufacturer/businesses?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerBusinesses.status, 200, 'Manufacturer admin may list linked businesses.');
  const manufacturerBusinessRows = await manufacturerBusinesses.json();
  assert.deepEqual(manufacturerBusinessRows.map((business) => business.id), ['qa-smoke-tenant'], 'Client-supplied manufacturerId must not override authenticated tenant scope.');


  const pauseLinkedBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(pauseLinkedBusiness.status, 200, 'Manufacturer may pause a business in its own network.');
  assert.equal((await pauseLinkedBusiness.json()).isPaused, true, 'Paused state must be persisted and returned.');

  const restoreLinkedBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'active' }),
  });
  assert.equal(restoreLinkedBusiness.status, 200, 'Manufacturer may reactivate a business in its own network.');
  assert.equal((await restoreLinkedBusiness.json()).isPaused, false, 'Active state must be persisted and returned.');

  const cannotPauseForeignBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(cannotPauseForeignBusiness.status, 404, 'Manufacturer cannot pause a business outside its network.');

  const manufacturerStands = await fetch(baseUrl + '/api/manufacturer/stands', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerStands.status, 200, 'Manufacturer admin may list its own produced cartels.');
  assert.deepEqual((await manufacturerStands.json()).map((cartel) => cartel.id), ['qa-mfg-cartel'], 'Manufacturer cartel list must be tenant-scoped.');

  const manufacturerAtRisk = await fetch(baseUrl + '/api/manufacturer/businesses/at-risk?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerAtRisk.status, 200, 'Manufacturer admin may read at-risk business metrics.');
  assert.deepEqual((await manufacturerAtRisk.json()).map((item) => item.business.id), ['qa-smoke-tenant'], 'At-risk metrics must use authenticated manufacturer scope.');

  const businessCannotReadManufacturer = await fetch(baseUrl + '/api/manufacturer/businesses', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(businessCannotReadManufacturer.status, 403, 'Business owner must not access manufacturer endpoints.');

  const invalidManufacturerBusiness = await fetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ name: 'X', email: 'invalid', phone: '1', category: '', reviewUrl: 'https://example.com' }),
  });
  assert.equal(invalidManufacturerBusiness.status, 400, 'Manufacturer onboarding must validate business details and Google destination.');

  const createManufacturerBusiness = await fetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({
      name: 'QA Newly Onboarded Business',
      email: 'new-business@example.test',
      phone: '+54 11 5555-0101',
      category: 'Restaurante',
      reviewUrl: targetUrl,
      manufacturerId: 'qa-other-tenant',
    }),
  });
  assert.equal(createManufacturerBusiness.status, 201, 'Manufacturer may create a linked business and its first cartel.');
  const createdBusiness = await createManufacturerBusiness.json();
  assert.equal(createdBusiness.business.manufacturerId, 'qa-manufacturer', 'Business ownership must use the authenticated manufacturer, not client input.');
  assert.equal(createdBusiness.cartel.manufacturerId, 'qa-manufacturer', 'The initial cartel must be attributed to the authenticated manufacturer.');
  assert.match(createdBusiness.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'The invitation must be a high-entropy magic-link token.');

  const reissuedInvitation = await fetch(baseUrl + '/api/manufacturer/businesses/' + createdBusiness.business.id + '/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(reissuedInvitation.status, 200, 'Manufacturer may issue a fresh invitation for its own business.');
  const reissuedInvitationBody = await reissuedInvitation.json();
  assert.match(reissuedInvitationBody.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'Reissued invitation must be a high-entropy magic-link token.');

  const foreignInvitation = await fetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(foreignInvitation.status, 404, 'Manufacturer must not invite a business outside its network.');

  const invitedBusinessLogin = await fetch(baseUrl + '/api/auth/callback', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: reissuedInvitationBody.inviteToken }),
  });
  assert.equal(invitedBusinessLogin.status, 200, 'Business invitation token must activate the invited account.');
  const invitedIdentity = await invitedBusinessLogin.json();
  assert.equal(invitedIdentity.tenant.type, 'business', 'Invitation must authenticate into the new business tenant.');
  assert.equal(invitedIdentity.user.email, 'new-business@example.test', 'Invitation must authenticate the invited email.');

  const adminDenied = await fetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(adminDenied.status, 403, 'Business owner must not access platform administration.');

  const adminTenants = await fetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(adminToken),
  });
  assert.equal(adminTenants.status, 200, 'Platform admin may list tenants.');
  const tenants = await adminTenants.json();
  assert.ok(tenants.some((tenant) => tenant.id === 'qa-smoke-tenant'), 'Admin list must include tenant records.');

  const suspendTenant = await fetch(baseUrl + '/api/admin/tenants/qa-other-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(suspendTenant.status, 200, 'Platform admin may suspend a business tenant.');

  const restoreTenant = await fetch(baseUrl + '/api/admin/tenants/qa-other-tenant/restore', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(restoreTenant.status, 200, 'Platform admin may restore a suspended tenant.');

  const cannotSuspendPlatform = await fetch(baseUrl + '/api/admin/tenants/qa-platform-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(cannotSuspendPlatform.status, 404, 'Platform tenant itself must never be suspendable.');

  queryHasPass("SELECT CASE WHEN (SELECT COUNT(*) FROM platform_audit_logs WHERE target_tenant_id = 'qa-other-tenant') = 2 THEN 'PASS' ELSE 'FAIL' END;");

  const googleConnectionUnauthenticated = await fetch(baseUrl + '/api/business/google/connection');
  assert.equal(googleConnectionUnauthenticated.status, 401, 'Google connection must require an authenticated business owner.');
  const googleOAuthStaffDenied = await fetch(baseUrl + '/api/business/google/oauth/start', { method:'POST', headers:sessionHeaders(staffToken,true), body:JSON.stringify({}) });
  assert.equal(googleOAuthStaffDenied.status, 401, 'Business staff must not start Google OAuth.');
  const googleOAuthMissingConfig = await fetch(baseUrl + '/api/business/google/oauth/start', { method:'POST', headers:sessionHeaders(ownerToken,true), body:JSON.stringify({}) });
  assert.equal(googleOAuthMissingConfig.status, 503, 'OAuth must fail closed until secrets are configured.');

  const oauthState = randomBytes(32).toString('base64url');
  queryHasPass("INSERT INTO google_oauth_states (state_hash, user_id, tenant_id, code_verifier_ciphertext, expires_at) VALUES ('" + hash(oauthState) + "', 'qa-owner', 'qa-smoke-tenant', 'v1.test.test', datetime('now', '+10 minutes')); SELECT 'PASS';");
  const oauthCallbackFirstUse = await fetch(baseUrl + '/api/oauth/google/callback?state=' + oauthState + '&code=fake-code', {
    headers: sessionHeaders(ownerToken),
    redirect: 'manual',
  });
  assert.equal(oauthCallbackFirstUse.status, 303, 'A valid OAuth state must be consumed once, even if OAuth secrets are not configured.');
  const oauthCallbackReplay = await fetch(baseUrl + '/api/oauth/google/callback?state=' + oauthState + '&code=fake-code', {
    headers: sessionHeaders(ownerToken),
    redirect: 'manual',
  });
  assert.equal(oauthCallbackReplay.status, 400, 'A consumed OAuth state must not be reusable.');


  queryHasPass("INSERT INTO google_business_connections (tenant_id, connected_by_user_id, refresh_token_ciphertext, scopes) VALUES ('qa-smoke-tenant', 'qa-owner', 'v1.invalid.invalid', 'https://www.googleapis.com/auth/business.manage'); SELECT 'PASS';");
  const googleOwnerConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(ownerToken) });
  assert.equal(googleOwnerConnection.status, 200);
  assert.equal((await googleOwnerConnection.json()).isConnected, true, 'The owner must see the connection for their own tenant.');

  const googleOtherTenantConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(otherToken) });
  assert.equal(googleOtherTenantConnection.status, 200);
  assert.equal((await googleOtherTenantConnection.json()).isConnected, false, 'A different business tenant must not see another tenant Google connection.');

  const googleOtherTenantDisconnect = await fetch(baseUrl + '/api/business/google/connection', {
    method: 'DELETE', headers: sessionHeaders(otherToken, true),
  });
  assert.equal(googleOtherTenantDisconnect.status, 200, 'A tenant may disconnect its own empty Google connection.');
  queryHasPass("SELECT CASE WHEN EXISTS (SELECT 1 FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant') THEN 'PASS' ELSE 'FAIL' END;");

  const googleStaffConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(staffToken) });
  assert.equal(googleStaffConnection.status, 401, 'Business staff must not read or manage the Google connection.');

  queryHasPass("DELETE FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant'; SELECT 'PASS';");

  const ownerList = await fetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(ownerList.status, 200, 'Business owner must be able to list their cartels.');

  const staffList = await fetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(staffList.status, 200, 'Business staff must be able to read cartels.');

  const staffCreate = await fetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden', targetUrl }),
  });
  assert.equal(staffCreate.status, 403, 'Staff must not create cartels.');

  const staffEdit = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden edit' }),
  });
  assert.equal(staffEdit.status, 403, 'Staff must not edit cartels.');

  const staffTrash = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ status: 'trash' }),
  });
  assert.equal(staffTrash.status, 403, 'Staff must not trash or restore cartels.');

  const staffReplace = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/replace', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden replacement' }),
  });
  assert.equal(staffReplace.status, 403, 'Staff must not replace cartels.');

  const crossTenant = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(crossTenant.status, 404, 'A different tenant must not access this cartel.');

  const ownerCreate = await fetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({
      name: 'Owner-created QA cartel',
      locationDescription: 'Local test',
      targetUrl,
      nfcEnabled: true,
      qrEnabled: true,
    }),
  });
  assert.equal(ownerCreate.status, 201, 'Business owner must be able to create a cartel.');

  const ownerEdit = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Smoke Cartel Updated' }),
  });
  assert.equal(ownerEdit.status, 200, 'Business owner must be able to edit a cartel.');

  const testScan = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-scan', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ channel: 'nfc' }),
  });
  assert.equal(testScan.status, 200, 'Staff may run a test scan without recording a real visitor.');

  const detail = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/detail', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(detail.status, 200, 'Owner must be able to read cartel metrics and timeline.');

  const summary = await fetch(baseUrl + '/api/business/summary', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(summary.status, 200, 'Owner must be able to read business metrics.');

  const qr = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/qr', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(qr.status, 200, 'Staff may retrieve the QR destination for printing.');

  const linkTest = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-link', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(linkTest.status, 200, 'Owner must be able to test a cartel link without creating a scan.');

  for (const channel of ['qr', 'nfc']) {
    const response = await fetch(baseUrl + '/r/' + shortCode + '?via=' + channel, { redirect: 'manual' });
    assert.equal(response.status, 302, channel.toUpperCase() + ' link should redirect.');
    assert.equal(response.headers.get('location'), targetUrl, 'Redirect destination must match the stored Google URL.');
    assert.equal(response.headers.get('cache-control'), 'no-store', 'Redirect must not be cached.');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer', 'Redirect must not leak referrers.');
  }

  let firstScanAlert;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const alertsResponse = await fetch(baseUrl + '/api/business/alerts', {
      headers: sessionHeaders(ownerToken),
    });
    assert.equal(alertsResponse.status, 200, 'Owner must be able to list business alerts.');
    const alerts = await alertsResponse.json();
    firstScanAlert = alerts.find((alert) => alert.type === 'first_scan');
    if (firstScanAlert) break;
    await delay(100);
  }
  assert.ok(firstScanAlert, 'The first real scan must create a persisted first-scan alert.');
  assert.equal(firstScanAlert.tenantId, 'qa-smoke-tenant', 'Alert must belong to the authenticated business tenant.');
  assert.equal(firstScanAlert.read, false, 'New alert must be unread.');
  assert.equal((await (await fetch(baseUrl + '/api/business/alerts', { headers: sessionHeaders(ownerToken) })).json()).filter((alert) => alert.type === 'first_scan').length, 1, 'Repeated real scans must not duplicate the first-scan alert.');

  const otherAlerts = await fetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(otherAlerts.status, 200, 'Other tenant may read its own alert inbox.');
  assert.deepEqual(await otherAlerts.json(), [], 'Alerts must not leak across tenants.');

  const markRead = await fetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(markRead.status, 204, 'Owner must be able to mark their own alert as read.');

  const alertsAfterRead = await fetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(ownerToken),
  });
  const updatedAlerts = await alertsAfterRead.json();
  assert.equal(updatedAlerts.find((alert) => alert.id === firstScanAlert.id)?.read, true, 'Read state must persist.');

  const crossTenantMarkRead = await fetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(otherToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(crossTenantMarkRead.status, 404, 'A tenant must not mark another tenant alert as read.');

  const reportPreview = await fetch(baseUrl + '/api/business/reports/weekly-preview', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(reportPreview.status, 200, 'Owner must receive a real weekly report preview.');
  const preview = await reportPreview.json();
  assert.match(preview.line1, /interacciones reales/, 'Weekly preview must describe measured interactions.');
  assert.match(preview.line3, /no están conectadas/, 'Weekly preview must not invent Google review estimates.');
  assert.equal(typeof preview.suggestedAction, 'string');

  const monthlyReports = await fetch(baseUrl + '/api/business/reports', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(monthlyReports.status, 200, 'Owner must receive monthly aggregates.');
  const reportRows = await monthlyReports.json();
  assert.ok(reportRows.some((report) => report.totalScans >= 1), 'Monthly reports must include the real QR/NFC redirect.');

  const staffListBefore = await fetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  assert.equal(staffListBefore.status, 200, 'Owner may list staff.');
  assert.deepEqual(await staffListBefore.json(), [], 'New tenant starts with an empty staff roster.');
  const staffAddDenied = await fetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Staff forbidden', role: 'Atención' }),
  });
  assert.equal(staffAddDenied.status, 403, 'Staff cannot add other staff members.');
  const staffRosterCreate = await fetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador', role: 'Barista' }),
  });
  assert.equal(staffRosterCreate.status, 201, 'Owner may create a staff member.');
  const staffMember = await staffRosterCreate.json();
  assert.match(staffMember.shortCode, /^[a-z0-9]{7}$/);
  assert.equal(staffMember.scansThisMonth, 0);
  const staffRosterEdit = await fetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'PATCH', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador Editado', role: 'Encargado' }),
  });
  assert.equal(staffRosterEdit.status, 200, 'Owner may edit staff details.');
  const staffRedirect = await fetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(staffRedirect.status, 302, 'Staff QR link redirects to the business Google destination.');
  assert.equal(staffRedirect.headers.get('location'), targetUrl);
  await delay(100);
  const staffScan = await wrangler(['d1', 'execute', 'tabora-reviews-db', '--local', '--json', '--command',
    "SELECT COUNT(*) AS count FROM scans WHERE staff_id = '" + staffMember.id + "' AND is_test = 0;"]);
  assert.match(staffScan, /"count":\s*1/, 'Staff QR scan must be attributed to that staff member.');
  const staffListAfter = await fetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  const staffMembers = await staffListAfter.json();
  assert.equal(staffMembers[0].scansThisMonth, 1, 'Staff monthly count must come from real scans.');
  const staffDelete = await fetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'DELETE', headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(staffDelete.status, 200, 'Owner may deactivate staff without deleting historical scans.');
  const inactiveStaffRedirect = await fetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(inactiveStaffRedirect.status, 404, 'Inactive staff QR must stop redirecting.');

  const defaultReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(defaultReportSettings.status, 200, 'Owner may read report preferences.');
  assert.equal((await defaultReportSettings.json()).deliveryDay, 'monday');

  const staffReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ deliveryDay: 'friday' }),
  });
  assert.equal(staffReportSettings.status, 403, 'Staff must not change report delivery preferences.');

  const updateReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ deliveryDay: 'friday', deliveryHour: '10:30', channel: 'email', emailRecipient: 'reports@example.test' }),
  });
  assert.equal(updateReportSettings.status, 200, 'Owner may save report preferences. Response: ' + await updateReportSettings.clone().text());
  const savedReportSettings = await updateReportSettings.json();
  assert.equal(savedReportSettings.deliveryDay, 'friday');
  assert.equal(savedReportSettings.deliveryHour, '10:30');

  const invalidReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ channel: 'whatsapp', whatsappPhone: 'not-a-phone' }),
  });
  assert.equal(invalidReportSettings.status, 400, 'Invalid WhatsApp numbers must be rejected.');

  queryHasPass("UPDATE cartels SET nfc_enabled = 0 WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT nfc_enabled FROM cartels WHERE id = 'qa-smoke-cartel') = 0 THEN 'PASS' ELSE 'FAIL' END;");
  const disabledNfc = await fetch(baseUrl + '/r/' + shortCode + '?via=nfc', { redirect: 'manual' });
  assert.equal(disabledNfc.status, 404, 'Disabled NFC channel must not redirect.');

  queryHasPass("UPDATE cartels SET target_url = 'https://example.invalid/review' WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT target_url FROM cartels WHERE id = 'qa-smoke-cartel') = 'https://example.invalid/review' THEN 'PASS' ELSE 'FAIL' END;");
  const unsafeDestination = await fetch(baseUrl + '/r/' + shortCode + '?via=qr', { redirect: 'manual' });
  assert.equal(unsafeDestination.status, 404, 'A non-Google destination must never redirect.');

  console.log('Worker smoke tests passed: auth, CSRF, tenant isolation, owner/staff/platform-admin permissions, business alerts, real weekly/monthly reports, report settings, metrics, QR/NFC redirects and destination validation.');
} finally {
  worker.kill('SIGTERM');
  await delay(300);
}
 + legacySalt.toString('base64') + '
function wrangler(args) {
  return execFileSync('npx', ['wrangler', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForWorker() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(baseUrl + '/healthz');
      if (response.status === 200) return;
    } catch {
      // Wrangler is still starting.
    }
    await delay(500);
  }
  throw new Error('El Worker local no respondió en /healthz.');
}

function queryHasPass(sql) {
  const output = wrangler([
    'd1', 'execute', 'tabora-reviews-db', '--local', '--command', sql,
  ]);
  assert.match(output, /PASS/, 'La consulta D1 no devolvió PASS: ' + output);
}

function sessionHeaders(token, write = false) {
  return {
    Cookie: 'tabora_session=' + token,
    ...(write ? { Origin: baseUrl, 'Content-Type': 'application/json' } : {}),
  };
}

wrangler(['d1', 'migrations', 'apply', 'tabora-reviews-db', '--local']);
wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES " +
    "('qa-smoke-tenant', 'business', 'QA Smoke', 'qa-smoke', 'owner@example.test', 'active'), " +
    "('qa-other-tenant', 'business', 'QA Other', 'qa-other', 'other@example.test', 'active'), " +
    "('qa-manufacturer', 'manufacturer', 'QA Manufacturer', 'qa-manufacturer', 'factory@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES " +
    "('qa-owner', 'owner@example.test', 'QA Owner', NULL, datetime('now'), 'active'), " +
    "('qa-staff', 'staff@example.test', 'QA Staff', NULL, datetime('now'), 'active'), " +
    "('qa-other-owner', 'other@example.test', 'QA Other Owner', NULL, datetime('now'), 'active'), " +
     "('qa-manufacturer-user', 'factory@example.test', 'QA Manufacturer User', NULL, datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES " +
    "('qa-owner', 'qa-smoke-tenant', 'business_owner'), " +
    "('qa-staff', 'qa-smoke-tenant', 'business_staff'), " +
    "('qa-other-owner', 'qa-other-tenant', 'business_owner'), " +
     "('qa-manufacturer-user', 'qa-manufacturer', 'manufacturer_admin'); " +
  "INSERT INTO sessions (id_hash, user_id, expires_at) VALUES " +
    "('" + hash(ownerToken) + "', 'qa-owner', datetime('now', '+1 hour')), " +
    "('" + hash(staffToken) + "', 'qa-staff', datetime('now', '+1 hour')), " +
    "('" + hash(otherToken) + "', 'qa-other-owner', datetime('now', '+1 hour')), " +
   "('" + hash(manufacturerToken) + "', 'qa-manufacturer-user', datetime('now', '+1 hour')); " +
  "INSERT INTO cartels (id, tenant_id, business_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
    "VALUES ('qa-smoke-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', '" + shortCode + "', 'QA Smoke Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-smoke-cartel'); " +
   "UPDATE tenants SET manufacturer_id = 'qa-manufacturer' WHERE id = 'qa-smoke-tenant'; " +
  "INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
   "VALUES ('qa-mfg-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', 'qa-manufacturer', 'qaMFG01', 'QA Manufacturer Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-mfg-cartel');",
]);

wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES ('qa-platform-tenant', 'platform', 'QA Platform', 'qa-platform', 'admin@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES ('qa-platform-admin', 'admin@example.test', 'QA Platform Admin', NULL, datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES ('qa-platform-admin', 'qa-platform-tenant', 'platform_admin'); " +
  "INSERT INTO sessions (id_hash, user_id, expires_at) VALUES ('" + hash(adminToken) + "', 'qa-platform-admin', datetime('now', '+1 hour'));",
]);

const worker = spawn('npx', [
  'wrangler', 'dev', '--local', '--var', 'COOKIE_INSECURE:1',
  '--ip', '127.0.0.1', '--port', '8787',
], { stdio: 'ignore' });

try {
  await waitForWorker();

  const health = await fetch(baseUrl + '/healthz');
  assert.equal(health.status, 200, 'Health check should succeed with local D1.');

  const unauthenticated = await fetch(baseUrl + '/api/business/stands');
  assert.equal(unauthenticated.status, 403, 'Business API must reject unauthenticated requests.');

  const csrf = await fetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(csrf.status, 403, 'Write APIs must reject requests without a same-origin Origin header.');

  const invalidRegistration = await fetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({}),
  });
  assert.equal(invalidRegistration.status, 400, 'Registration must validate input before creating an account.');

  const directLogin = await fetch(baseUrl + '/api/auth/login-direct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ email: 'owner@example.test', role: 'business_owner' }),
  });
  assert.equal(directLogin.status, 403, 'Demo direct login must remain disabled.');


  const manufacturerSummary = await fetch(baseUrl + '/api/manufacturer/summary', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerSummary.status, 200, 'Manufacturer admin may read its summary.');
  const manufacturerStats = await manufacturerSummary.json();
  assert.equal(manufacturerStats.businessesCount, 1, 'Manufacturer summary counts only linked businesses.');
  assert.equal(manufacturerStats.activeCartelesCount, 1, 'Manufacturer summary counts only its active cartels.');
  assert.equal(manufacturerStats.mrr, null, 'Manufacturer MRR must remain unavailable until billing data exists.');

  const manufacturerBusinesses = await fetch(baseUrl + '/api/manufacturer/businesses?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerBusinesses.status, 200, 'Manufacturer admin may list linked businesses.');
  const manufacturerBusinessRows = await manufacturerBusinesses.json();
  assert.deepEqual(manufacturerBusinessRows.map((business) => business.id), ['qa-smoke-tenant'], 'Client-supplied manufacturerId must not override authenticated tenant scope.');


  const pauseLinkedBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(pauseLinkedBusiness.status, 200, 'Manufacturer may pause a business in its own network.');
  assert.equal((await pauseLinkedBusiness.json()).isPaused, true, 'Paused state must be persisted and returned.');

  const restoreLinkedBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'active' }),
  });
  assert.equal(restoreLinkedBusiness.status, 200, 'Manufacturer may reactivate a business in its own network.');
  assert.equal((await restoreLinkedBusiness.json()).isPaused, false, 'Active state must be persisted and returned.');

  const cannotPauseForeignBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(cannotPauseForeignBusiness.status, 404, 'Manufacturer cannot pause a business outside its network.');

  const manufacturerStands = await fetch(baseUrl + '/api/manufacturer/stands', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerStands.status, 200, 'Manufacturer admin may list its own produced cartels.');
  assert.deepEqual((await manufacturerStands.json()).map((cartel) => cartel.id), ['qa-mfg-cartel'], 'Manufacturer cartel list must be tenant-scoped.');

  const manufacturerAtRisk = await fetch(baseUrl + '/api/manufacturer/businesses/at-risk?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerAtRisk.status, 200, 'Manufacturer admin may read at-risk business metrics.');
  assert.deepEqual((await manufacturerAtRisk.json()).map((item) => item.business.id), ['qa-smoke-tenant'], 'At-risk metrics must use authenticated manufacturer scope.');

  const businessCannotReadManufacturer = await fetch(baseUrl + '/api/manufacturer/businesses', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(businessCannotReadManufacturer.status, 403, 'Business owner must not access manufacturer endpoints.');

  const invalidManufacturerBusiness = await fetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ name: 'X', email: 'invalid', phone: '1', category: '', reviewUrl: 'https://example.com' }),
  });
  assert.equal(invalidManufacturerBusiness.status, 400, 'Manufacturer onboarding must validate business details and Google destination.');

  const createManufacturerBusiness = await fetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({
      name: 'QA Newly Onboarded Business',
      email: 'new-business@example.test',
      phone: '+54 11 5555-0101',
      category: 'Restaurante',
      reviewUrl: targetUrl,
      manufacturerId: 'qa-other-tenant',
    }),
  });
  assert.equal(createManufacturerBusiness.status, 201, 'Manufacturer may create a linked business and its first cartel.');
  const createdBusiness = await createManufacturerBusiness.json();
  assert.equal(createdBusiness.business.manufacturerId, 'qa-manufacturer', 'Business ownership must use the authenticated manufacturer, not client input.');
  assert.equal(createdBusiness.cartel.manufacturerId, 'qa-manufacturer', 'The initial cartel must be attributed to the authenticated manufacturer.');
  assert.match(createdBusiness.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'The invitation must be a high-entropy magic-link token.');

  const reissuedInvitation = await fetch(baseUrl + '/api/manufacturer/businesses/' + createdBusiness.business.id + '/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(reissuedInvitation.status, 200, 'Manufacturer may issue a fresh invitation for its own business.');
  const reissuedInvitationBody = await reissuedInvitation.json();
  assert.match(reissuedInvitationBody.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'Reissued invitation must be a high-entropy magic-link token.');

  const foreignInvitation = await fetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(foreignInvitation.status, 404, 'Manufacturer must not invite a business outside its network.');

  const invitedBusinessLogin = await fetch(baseUrl + '/api/auth/callback', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: reissuedInvitationBody.inviteToken }),
  });
  assert.equal(invitedBusinessLogin.status, 200, 'Business invitation token must activate the invited account.');
  const invitedIdentity = await invitedBusinessLogin.json();
  assert.equal(invitedIdentity.tenant.type, 'business', 'Invitation must authenticate into the new business tenant.');
  assert.equal(invitedIdentity.user.email, 'new-business@example.test', 'Invitation must authenticate the invited email.');

  const adminDenied = await fetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(adminDenied.status, 403, 'Business owner must not access platform administration.');

  const adminTenants = await fetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(adminToken),
  });
  assert.equal(adminTenants.status, 200, 'Platform admin may list tenants.');
  const tenants = await adminTenants.json();
  assert.ok(tenants.some((tenant) => tenant.id === 'qa-smoke-tenant'), 'Admin list must include tenant records.');

  const suspendTenant = await fetch(baseUrl + '/api/admin/tenants/qa-other-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(suspendTenant.status, 200, 'Platform admin may suspend a business tenant.');

  const restoreTenant = await fetch(baseUrl + '/api/admin/tenants/qa-other-tenant/restore', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(restoreTenant.status, 200, 'Platform admin may restore a suspended tenant.');

  const cannotSuspendPlatform = await fetch(baseUrl + '/api/admin/tenants/qa-platform-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(cannotSuspendPlatform.status, 404, 'Platform tenant itself must never be suspendable.');

  queryHasPass("SELECT CASE WHEN (SELECT COUNT(*) FROM platform_audit_logs WHERE target_tenant_id = 'qa-other-tenant') = 2 THEN 'PASS' ELSE 'FAIL' END;");

  const googleConnectionUnauthenticated = await fetch(baseUrl + '/api/business/google/connection');
  assert.equal(googleConnectionUnauthenticated.status, 401, 'Google connection must require an authenticated business owner.');
  const googleOAuthStaffDenied = await fetch(baseUrl + '/api/business/google/oauth/start', { method:'POST', headers:sessionHeaders(staffToken,true), body:JSON.stringify({}) });
  assert.equal(googleOAuthStaffDenied.status, 401, 'Business staff must not start Google OAuth.');
  const googleOAuthMissingConfig = await fetch(baseUrl + '/api/business/google/oauth/start', { method:'POST', headers:sessionHeaders(ownerToken,true), body:JSON.stringify({}) });
  assert.equal(googleOAuthMissingConfig.status, 503, 'OAuth must fail closed until secrets are configured.');

  queryHasPass("INSERT INTO google_business_connections (tenant_id, connected_by_user_id, refresh_token_ciphertext, scopes) VALUES ('qa-smoke-tenant', 'qa-owner', 'v1.invalid.invalid', 'https://www.googleapis.com/auth/business.manage'); SELECT 'PASS';");
  const googleOwnerConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(ownerToken) });
  assert.equal(googleOwnerConnection.status, 200);
  assert.equal((await googleOwnerConnection.json()).isConnected, true, 'The owner must see the connection for their own tenant.');

  const googleOtherTenantConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(otherToken) });
  assert.equal(googleOtherTenantConnection.status, 200);
  assert.equal((await googleOtherTenantConnection.json()).isConnected, false, 'A different business tenant must not see another tenant Google connection.');

  const googleOtherTenantDisconnect = await fetch(baseUrl + '/api/business/google/connection', {
    method: 'DELETE', headers: sessionHeaders(otherToken, true),
  });
  assert.equal(googleOtherTenantDisconnect.status, 200, 'A tenant may disconnect its own empty Google connection.');
  queryHasPass("SELECT CASE WHEN EXISTS (SELECT 1 FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant') THEN 'PASS' ELSE 'FAIL' END;");

  const googleStaffConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(staffToken) });
  assert.equal(googleStaffConnection.status, 401, 'Business staff must not read or manage the Google connection.');

  queryHasPass("DELETE FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant'; SELECT 'PASS';");

  const ownerList = await fetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(ownerList.status, 200, 'Business owner must be able to list their cartels.');

  const staffList = await fetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(staffList.status, 200, 'Business staff must be able to read cartels.');

  const staffCreate = await fetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden', targetUrl }),
  });
  assert.equal(staffCreate.status, 403, 'Staff must not create cartels.');

  const staffEdit = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden edit' }),
  });
  assert.equal(staffEdit.status, 403, 'Staff must not edit cartels.');

  const staffTrash = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ status: 'trash' }),
  });
  assert.equal(staffTrash.status, 403, 'Staff must not trash or restore cartels.');

  const staffReplace = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/replace', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden replacement' }),
  });
  assert.equal(staffReplace.status, 403, 'Staff must not replace cartels.');

  const crossTenant = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(crossTenant.status, 404, 'A different tenant must not access this cartel.');

  const ownerCreate = await fetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({
      name: 'Owner-created QA cartel',
      locationDescription: 'Local test',
      targetUrl,
      nfcEnabled: true,
      qrEnabled: true,
    }),
  });
  assert.equal(ownerCreate.status, 201, 'Business owner must be able to create a cartel.');

  const ownerEdit = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Smoke Cartel Updated' }),
  });
  assert.equal(ownerEdit.status, 200, 'Business owner must be able to edit a cartel.');

  const testScan = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-scan', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ channel: 'nfc' }),
  });
  assert.equal(testScan.status, 200, 'Staff may run a test scan without recording a real visitor.');

  const detail = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/detail', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(detail.status, 200, 'Owner must be able to read cartel metrics and timeline.');

  const summary = await fetch(baseUrl + '/api/business/summary', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(summary.status, 200, 'Owner must be able to read business metrics.');

  const qr = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/qr', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(qr.status, 200, 'Staff may retrieve the QR destination for printing.');

  const linkTest = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-link', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(linkTest.status, 200, 'Owner must be able to test a cartel link without creating a scan.');

  for (const channel of ['qr', 'nfc']) {
    const response = await fetch(baseUrl + '/r/' + shortCode + '?via=' + channel, { redirect: 'manual' });
    assert.equal(response.status, 302, channel.toUpperCase() + ' link should redirect.');
    assert.equal(response.headers.get('location'), targetUrl, 'Redirect destination must match the stored Google URL.');
    assert.equal(response.headers.get('cache-control'), 'no-store', 'Redirect must not be cached.');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer', 'Redirect must not leak referrers.');
  }

  let firstScanAlert;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const alertsResponse = await fetch(baseUrl + '/api/business/alerts', {
      headers: sessionHeaders(ownerToken),
    });
    assert.equal(alertsResponse.status, 200, 'Owner must be able to list business alerts.');
    const alerts = await alertsResponse.json();
    firstScanAlert = alerts.find((alert) => alert.type === 'first_scan');
    if (firstScanAlert) break;
    await delay(100);
  }
  assert.ok(firstScanAlert, 'The first real scan must create a persisted first-scan alert.');
  assert.equal(firstScanAlert.tenantId, 'qa-smoke-tenant', 'Alert must belong to the authenticated business tenant.');
  assert.equal(firstScanAlert.read, false, 'New alert must be unread.');
  assert.equal((await (await fetch(baseUrl + '/api/business/alerts', { headers: sessionHeaders(ownerToken) })).json()).filter((alert) => alert.type === 'first_scan').length, 1, 'Repeated real scans must not duplicate the first-scan alert.');

  const otherAlerts = await fetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(otherAlerts.status, 200, 'Other tenant may read its own alert inbox.');
  assert.deepEqual(await otherAlerts.json(), [], 'Alerts must not leak across tenants.');

  const markRead = await fetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(markRead.status, 204, 'Owner must be able to mark their own alert as read.');

  const alertsAfterRead = await fetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(ownerToken),
  });
  const updatedAlerts = await alertsAfterRead.json();
  assert.equal(updatedAlerts.find((alert) => alert.id === firstScanAlert.id)?.read, true, 'Read state must persist.');

  const crossTenantMarkRead = await fetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(otherToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(crossTenantMarkRead.status, 404, 'A tenant must not mark another tenant alert as read.');

  const reportPreview = await fetch(baseUrl + '/api/business/reports/weekly-preview', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(reportPreview.status, 200, 'Owner must receive a real weekly report preview.');
  const preview = await reportPreview.json();
  assert.match(preview.line1, /interacciones reales/, 'Weekly preview must describe measured interactions.');
  assert.match(preview.line3, /no están conectadas/, 'Weekly preview must not invent Google review estimates.');
  assert.equal(typeof preview.suggestedAction, 'string');

  const monthlyReports = await fetch(baseUrl + '/api/business/reports', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(monthlyReports.status, 200, 'Owner must receive monthly aggregates.');
  const reportRows = await monthlyReports.json();
  assert.ok(reportRows.some((report) => report.totalScans >= 1), 'Monthly reports must include the real QR/NFC redirect.');

  const staffListBefore = await fetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  assert.equal(staffListBefore.status, 200, 'Owner may list staff.');
  assert.deepEqual(await staffListBefore.json(), [], 'New tenant starts with an empty staff roster.');
  const staffAddDenied = await fetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Staff forbidden', role: 'Atención' }),
  });
  assert.equal(staffAddDenied.status, 403, 'Staff cannot add other staff members.');
  const staffRosterCreate = await fetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador', role: 'Barista' }),
  });
  assert.equal(staffRosterCreate.status, 201, 'Owner may create a staff member.');
  const staffMember = await staffRosterCreate.json();
  assert.match(staffMember.shortCode, /^[a-z0-9]{7}$/);
  assert.equal(staffMember.scansThisMonth, 0);
  const staffRosterEdit = await fetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'PATCH', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador Editado', role: 'Encargado' }),
  });
  assert.equal(staffRosterEdit.status, 200, 'Owner may edit staff details.');
  const staffRedirect = await fetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(staffRedirect.status, 302, 'Staff QR link redirects to the business Google destination.');
  assert.equal(staffRedirect.headers.get('location'), targetUrl);
  await delay(100);
  const staffScan = await wrangler(['d1', 'execute', 'tabora-reviews-db', '--local', '--json', '--command',
    "SELECT COUNT(*) AS count FROM scans WHERE staff_id = '" + staffMember.id + "' AND is_test = 0;"]);
  assert.match(staffScan, /"count":\s*1/, 'Staff QR scan must be attributed to that staff member.');
  const staffListAfter = await fetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  const staffMembers = await staffListAfter.json();
  assert.equal(staffMembers[0].scansThisMonth, 1, 'Staff monthly count must come from real scans.');
  const staffDelete = await fetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'DELETE', headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(staffDelete.status, 200, 'Owner may deactivate staff without deleting historical scans.');
  const inactiveStaffRedirect = await fetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(inactiveStaffRedirect.status, 404, 'Inactive staff QR must stop redirecting.');

  const defaultReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(defaultReportSettings.status, 200, 'Owner may read report preferences.');
  assert.equal((await defaultReportSettings.json()).deliveryDay, 'monday');

  const staffReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ deliveryDay: 'friday' }),
  });
  assert.equal(staffReportSettings.status, 403, 'Staff must not change report delivery preferences.');

  const updateReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ deliveryDay: 'friday', deliveryHour: '10:30', channel: 'email', emailRecipient: 'reports@example.test' }),
  });
  assert.equal(updateReportSettings.status, 200, 'Owner may save report preferences. Response: ' + await updateReportSettings.clone().text());
  const savedReportSettings = await updateReportSettings.json();
  assert.equal(savedReportSettings.deliveryDay, 'friday');
  assert.equal(savedReportSettings.deliveryHour, '10:30');

  const invalidReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ channel: 'whatsapp', whatsappPhone: 'not-a-phone' }),
  });
  assert.equal(invalidReportSettings.status, 400, 'Invalid WhatsApp numbers must be rejected.');

  queryHasPass("UPDATE cartels SET nfc_enabled = 0 WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT nfc_enabled FROM cartels WHERE id = 'qa-smoke-cartel') = 0 THEN 'PASS' ELSE 'FAIL' END;");
  const disabledNfc = await fetch(baseUrl + '/r/' + shortCode + '?via=nfc', { redirect: 'manual' });
  assert.equal(disabledNfc.status, 404, 'Disabled NFC channel must not redirect.');

  queryHasPass("UPDATE cartels SET target_url = 'https://example.invalid/review' WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT target_url FROM cartels WHERE id = 'qa-smoke-cartel') = 'https://example.invalid/review' THEN 'PASS' ELSE 'FAIL' END;");
  const unsafeDestination = await fetch(baseUrl + '/r/' + shortCode + '?via=qr', { redirect: 'manual' });
  assert.equal(unsafeDestination.status, 404, 'A non-Google destination must never redirect.');

  console.log('Worker smoke tests passed: auth, CSRF, tenant isolation, owner/staff/platform-admin permissions, business alerts, real weekly/monthly reports, report settings, metrics, QR/NFC redirects and destination validation.');
} finally {
  worker.kill('SIGTERM');
  await delay(300);
}
 + Buffer.from(legacyBits).toString('base64');

function wrangler(args) {
  return execFileSync('npx', ['wrangler', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForWorker() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(baseUrl + '/healthz');
      if (response.status === 200) return;
    } catch {
      // Wrangler is still starting.
    }
    await delay(500);
  }
  throw new Error('El Worker local no respondió en /healthz.');
}

function queryHasPass(sql) {
  const output = wrangler([
    'd1', 'execute', 'tabora-reviews-db', '--local', '--command', sql,
  ]);
  assert.match(output, /PASS/, 'La consulta D1 no devolvió PASS: ' + output);
}

function sessionHeaders(token, write = false) {
  return {
    Cookie: 'tabora_session=' + token,
    ...(write ? { Origin: baseUrl, 'Content-Type': 'application/json' } : {}),
  };
}

wrangler(['d1', 'migrations', 'apply', 'tabora-reviews-db', '--local']);
wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES " +
    "('qa-smoke-tenant', 'business', 'QA Smoke', 'qa-smoke', 'owner@example.test', 'active'), " +
    "('qa-other-tenant', 'business', 'QA Other', 'qa-other', 'other@example.test', 'active'), " +
    "('qa-manufacturer', 'manufacturer', 'QA Manufacturer', 'qa-manufacturer', 'factory@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES " +
    "('qa-owner', 'owner@example.test', 'QA Owner', NULL, datetime('now'), 'active'), " +
    "('qa-staff', 'staff@example.test', 'QA Staff', NULL, datetime('now'), 'active'), " +
    "('qa-other-owner', 'other@example.test', 'QA Other Owner', NULL, datetime('now'), 'active'), " +
     "('qa-manufacturer-user', 'factory@example.test', 'QA Manufacturer User', NULL, datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES " +
    "('qa-owner', 'qa-smoke-tenant', 'business_owner'), " +
    "('qa-staff', 'qa-smoke-tenant', 'business_staff'), " +
    "('qa-other-owner', 'qa-other-tenant', 'business_owner'), " +
     "('qa-manufacturer-user', 'qa-manufacturer', 'manufacturer_admin'); " +
  "INSERT INTO sessions (id_hash, user_id, expires_at) VALUES " +
    "('" + hash(ownerToken) + "', 'qa-owner', datetime('now', '+1 hour')), " +
    "('" + hash(staffToken) + "', 'qa-staff', datetime('now', '+1 hour')), " +
    "('" + hash(otherToken) + "', 'qa-other-owner', datetime('now', '+1 hour')), " +
   "('" + hash(manufacturerToken) + "', 'qa-manufacturer-user', datetime('now', '+1 hour')); " +
  "INSERT INTO cartels (id, tenant_id, business_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
    "VALUES ('qa-smoke-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', '" + shortCode + "', 'QA Smoke Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-smoke-cartel'); " +
   "UPDATE tenants SET manufacturer_id = 'qa-manufacturer' WHERE id = 'qa-smoke-tenant'; " +
  "INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
   "VALUES ('qa-mfg-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', 'qa-manufacturer', 'qaMFG01', 'QA Manufacturer Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-mfg-cartel');",
]);

wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES ('qa-platform-tenant', 'platform', 'QA Platform', 'qa-platform', 'admin@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES ('qa-platform-admin', 'admin@example.test', 'QA Platform Admin', NULL, datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES ('qa-platform-admin', 'qa-platform-tenant', 'platform_admin'); " +
  "INSERT INTO sessions (id_hash, user_id, expires_at) VALUES ('" + hash(adminToken) + "', 'qa-platform-admin', datetime('now', '+1 hour'));",
]);

const worker = spawn('npx', [
  'wrangler', 'dev', '--local', '--var', 'COOKIE_INSECURE:1',
  '--ip', '127.0.0.1', '--port', '8787',
], { stdio: 'ignore' });

try {
  await waitForWorker();

  const health = await fetch(baseUrl + '/healthz');
  assert.equal(health.status, 200, 'Health check should succeed with local D1.');

  const unauthenticated = await fetch(baseUrl + '/api/business/stands');
  assert.equal(unauthenticated.status, 403, 'Business API must reject unauthenticated requests.');

  const csrf = await fetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(csrf.status, 403, 'Write APIs must reject requests without a same-origin Origin header.');

  const invalidRegistration = await fetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({}),
  });
  assert.equal(invalidRegistration.status, 400, 'Registration must validate input before creating an account.');

  const directLogin = await fetch(baseUrl + '/api/auth/login-direct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ email: 'owner@example.test', role: 'business_owner' }),
  });
  assert.equal(directLogin.status, 403, 'Demo direct login must remain disabled.');


  const manufacturerSummary = await fetch(baseUrl + '/api/manufacturer/summary', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerSummary.status, 200, 'Manufacturer admin may read its summary.');
  const manufacturerStats = await manufacturerSummary.json();
  assert.equal(manufacturerStats.businessesCount, 1, 'Manufacturer summary counts only linked businesses.');
  assert.equal(manufacturerStats.activeCartelesCount, 1, 'Manufacturer summary counts only its active cartels.');
  assert.equal(manufacturerStats.mrr, null, 'Manufacturer MRR must remain unavailable until billing data exists.');

  const manufacturerBusinesses = await fetch(baseUrl + '/api/manufacturer/businesses?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerBusinesses.status, 200, 'Manufacturer admin may list linked businesses.');
  const manufacturerBusinessRows = await manufacturerBusinesses.json();
  assert.deepEqual(manufacturerBusinessRows.map((business) => business.id), ['qa-smoke-tenant'], 'Client-supplied manufacturerId must not override authenticated tenant scope.');


  const pauseLinkedBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(pauseLinkedBusiness.status, 200, 'Manufacturer may pause a business in its own network.');
  assert.equal((await pauseLinkedBusiness.json()).isPaused, true, 'Paused state must be persisted and returned.');

  const restoreLinkedBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'active' }),
  });
  assert.equal(restoreLinkedBusiness.status, 200, 'Manufacturer may reactivate a business in its own network.');
  assert.equal((await restoreLinkedBusiness.json()).isPaused, false, 'Active state must be persisted and returned.');

  const cannotPauseForeignBusiness = await fetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(cannotPauseForeignBusiness.status, 404, 'Manufacturer cannot pause a business outside its network.');

  const manufacturerStands = await fetch(baseUrl + '/api/manufacturer/stands', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerStands.status, 200, 'Manufacturer admin may list its own produced cartels.');
  assert.deepEqual((await manufacturerStands.json()).map((cartel) => cartel.id), ['qa-mfg-cartel'], 'Manufacturer cartel list must be tenant-scoped.');

  const manufacturerAtRisk = await fetch(baseUrl + '/api/manufacturer/businesses/at-risk?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerAtRisk.status, 200, 'Manufacturer admin may read at-risk business metrics.');
  assert.deepEqual((await manufacturerAtRisk.json()).map((item) => item.business.id), ['qa-smoke-tenant'], 'At-risk metrics must use authenticated manufacturer scope.');

  const businessCannotReadManufacturer = await fetch(baseUrl + '/api/manufacturer/businesses', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(businessCannotReadManufacturer.status, 403, 'Business owner must not access manufacturer endpoints.');

  const invalidManufacturerBusiness = await fetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ name: 'X', email: 'invalid', phone: '1', category: '', reviewUrl: 'https://example.com' }),
  });
  assert.equal(invalidManufacturerBusiness.status, 400, 'Manufacturer onboarding must validate business details and Google destination.');

  const createManufacturerBusiness = await fetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({
      name: 'QA Newly Onboarded Business',
      email: 'new-business@example.test',
      phone: '+54 11 5555-0101',
      category: 'Restaurante',
      reviewUrl: targetUrl,
      manufacturerId: 'qa-other-tenant',
    }),
  });
  assert.equal(createManufacturerBusiness.status, 201, 'Manufacturer may create a linked business and its first cartel.');
  const createdBusiness = await createManufacturerBusiness.json();
  assert.equal(createdBusiness.business.manufacturerId, 'qa-manufacturer', 'Business ownership must use the authenticated manufacturer, not client input.');
  assert.equal(createdBusiness.cartel.manufacturerId, 'qa-manufacturer', 'The initial cartel must be attributed to the authenticated manufacturer.');
  assert.match(createdBusiness.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'The invitation must be a high-entropy magic-link token.');

  const reissuedInvitation = await fetch(baseUrl + '/api/manufacturer/businesses/' + createdBusiness.business.id + '/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(reissuedInvitation.status, 200, 'Manufacturer may issue a fresh invitation for its own business.');
  const reissuedInvitationBody = await reissuedInvitation.json();
  assert.match(reissuedInvitationBody.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'Reissued invitation must be a high-entropy magic-link token.');

  const foreignInvitation = await fetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(foreignInvitation.status, 404, 'Manufacturer must not invite a business outside its network.');

  const invitedBusinessLogin = await fetch(baseUrl + '/api/auth/callback', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: reissuedInvitationBody.inviteToken }),
  });
  assert.equal(invitedBusinessLogin.status, 200, 'Business invitation token must activate the invited account.');
  const invitedIdentity = await invitedBusinessLogin.json();
  assert.equal(invitedIdentity.tenant.type, 'business', 'Invitation must authenticate into the new business tenant.');
  assert.equal(invitedIdentity.user.email, 'new-business@example.test', 'Invitation must authenticate the invited email.');

  const adminDenied = await fetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(adminDenied.status, 403, 'Business owner must not access platform administration.');

  const adminTenants = await fetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(adminToken),
  });
  assert.equal(adminTenants.status, 200, 'Platform admin may list tenants.');
  const tenants = await adminTenants.json();
  assert.ok(tenants.some((tenant) => tenant.id === 'qa-smoke-tenant'), 'Admin list must include tenant records.');

  const suspendTenant = await fetch(baseUrl + '/api/admin/tenants/qa-other-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(suspendTenant.status, 200, 'Platform admin may suspend a business tenant.');

  const restoreTenant = await fetch(baseUrl + '/api/admin/tenants/qa-other-tenant/restore', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(restoreTenant.status, 200, 'Platform admin may restore a suspended tenant.');

  const cannotSuspendPlatform = await fetch(baseUrl + '/api/admin/tenants/qa-platform-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(cannotSuspendPlatform.status, 404, 'Platform tenant itself must never be suspendable.');

  queryHasPass("SELECT CASE WHEN (SELECT COUNT(*) FROM platform_audit_logs WHERE target_tenant_id = 'qa-other-tenant') = 2 THEN 'PASS' ELSE 'FAIL' END;");

  const googleConnectionUnauthenticated = await fetch(baseUrl + '/api/business/google/connection');
  assert.equal(googleConnectionUnauthenticated.status, 401, 'Google connection must require an authenticated business owner.');
  const googleOAuthStaffDenied = await fetch(baseUrl + '/api/business/google/oauth/start', { method:'POST', headers:sessionHeaders(staffToken,true), body:JSON.stringify({}) });
  assert.equal(googleOAuthStaffDenied.status, 401, 'Business staff must not start Google OAuth.');
  const googleOAuthMissingConfig = await fetch(baseUrl + '/api/business/google/oauth/start', { method:'POST', headers:sessionHeaders(ownerToken,true), body:JSON.stringify({}) });
  assert.equal(googleOAuthMissingConfig.status, 503, 'OAuth must fail closed until secrets are configured.');

  queryHasPass("INSERT INTO google_business_connections (tenant_id, connected_by_user_id, refresh_token_ciphertext, scopes) VALUES ('qa-smoke-tenant', 'qa-owner', 'v1.invalid.invalid', 'https://www.googleapis.com/auth/business.manage'); SELECT 'PASS';");
  const googleOwnerConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(ownerToken) });
  assert.equal(googleOwnerConnection.status, 200);
  assert.equal((await googleOwnerConnection.json()).isConnected, true, 'The owner must see the connection for their own tenant.');

  const googleOtherTenantConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(otherToken) });
  assert.equal(googleOtherTenantConnection.status, 200);
  assert.equal((await googleOtherTenantConnection.json()).isConnected, false, 'A different business tenant must not see another tenant Google connection.');

  const googleOtherTenantDisconnect = await fetch(baseUrl + '/api/business/google/connection', {
    method: 'DELETE', headers: sessionHeaders(otherToken, true),
  });
  assert.equal(googleOtherTenantDisconnect.status, 200, 'A tenant may disconnect its own empty Google connection.');
  queryHasPass("SELECT CASE WHEN EXISTS (SELECT 1 FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant') THEN 'PASS' ELSE 'FAIL' END;");

  const googleStaffConnection = await fetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(staffToken) });
  assert.equal(googleStaffConnection.status, 401, 'Business staff must not read or manage the Google connection.');

  queryHasPass("DELETE FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant'; SELECT 'PASS';");

  const ownerList = await fetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(ownerList.status, 200, 'Business owner must be able to list their cartels.');

  const staffList = await fetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(staffList.status, 200, 'Business staff must be able to read cartels.');

  const staffCreate = await fetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden', targetUrl }),
  });
  assert.equal(staffCreate.status, 403, 'Staff must not create cartels.');

  const staffEdit = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden edit' }),
  });
  assert.equal(staffEdit.status, 403, 'Staff must not edit cartels.');

  const staffTrash = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ status: 'trash' }),
  });
  assert.equal(staffTrash.status, 403, 'Staff must not trash or restore cartels.');

  const staffReplace = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/replace', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden replacement' }),
  });
  assert.equal(staffReplace.status, 403, 'Staff must not replace cartels.');

  const crossTenant = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(crossTenant.status, 404, 'A different tenant must not access this cartel.');

  const ownerCreate = await fetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({
      name: 'Owner-created QA cartel',
      locationDescription: 'Local test',
      targetUrl,
      nfcEnabled: true,
      qrEnabled: true,
    }),
  });
  assert.equal(ownerCreate.status, 201, 'Business owner must be able to create a cartel.');

  const ownerEdit = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Smoke Cartel Updated' }),
  });
  assert.equal(ownerEdit.status, 200, 'Business owner must be able to edit a cartel.');

  const testScan = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-scan', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ channel: 'nfc' }),
  });
  assert.equal(testScan.status, 200, 'Staff may run a test scan without recording a real visitor.');

  const detail = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/detail', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(detail.status, 200, 'Owner must be able to read cartel metrics and timeline.');

  const summary = await fetch(baseUrl + '/api/business/summary', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(summary.status, 200, 'Owner must be able to read business metrics.');

  const qr = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/qr', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(qr.status, 200, 'Staff may retrieve the QR destination for printing.');

  const linkTest = await fetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-link', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(linkTest.status, 200, 'Owner must be able to test a cartel link without creating a scan.');

  for (const channel of ['qr', 'nfc']) {
    const response = await fetch(baseUrl + '/r/' + shortCode + '?via=' + channel, { redirect: 'manual' });
    assert.equal(response.status, 302, channel.toUpperCase() + ' link should redirect.');
    assert.equal(response.headers.get('location'), targetUrl, 'Redirect destination must match the stored Google URL.');
    assert.equal(response.headers.get('cache-control'), 'no-store', 'Redirect must not be cached.');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer', 'Redirect must not leak referrers.');
  }

  let firstScanAlert;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const alertsResponse = await fetch(baseUrl + '/api/business/alerts', {
      headers: sessionHeaders(ownerToken),
    });
    assert.equal(alertsResponse.status, 200, 'Owner must be able to list business alerts.');
    const alerts = await alertsResponse.json();
    firstScanAlert = alerts.find((alert) => alert.type === 'first_scan');
    if (firstScanAlert) break;
    await delay(100);
  }
  assert.ok(firstScanAlert, 'The first real scan must create a persisted first-scan alert.');
  assert.equal(firstScanAlert.tenantId, 'qa-smoke-tenant', 'Alert must belong to the authenticated business tenant.');
  assert.equal(firstScanAlert.read, false, 'New alert must be unread.');
  assert.equal((await (await fetch(baseUrl + '/api/business/alerts', { headers: sessionHeaders(ownerToken) })).json()).filter((alert) => alert.type === 'first_scan').length, 1, 'Repeated real scans must not duplicate the first-scan alert.');

  const otherAlerts = await fetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(otherAlerts.status, 200, 'Other tenant may read its own alert inbox.');
  assert.deepEqual(await otherAlerts.json(), [], 'Alerts must not leak across tenants.');

  const markRead = await fetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(markRead.status, 204, 'Owner must be able to mark their own alert as read.');

  const alertsAfterRead = await fetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(ownerToken),
  });
  const updatedAlerts = await alertsAfterRead.json();
  assert.equal(updatedAlerts.find((alert) => alert.id === firstScanAlert.id)?.read, true, 'Read state must persist.');

  const crossTenantMarkRead = await fetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(otherToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(crossTenantMarkRead.status, 404, 'A tenant must not mark another tenant alert as read.');

  const reportPreview = await fetch(baseUrl + '/api/business/reports/weekly-preview', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(reportPreview.status, 200, 'Owner must receive a real weekly report preview.');
  const preview = await reportPreview.json();
  assert.match(preview.line1, /interacciones reales/, 'Weekly preview must describe measured interactions.');
  assert.match(preview.line3, /no están conectadas/, 'Weekly preview must not invent Google review estimates.');
  assert.equal(typeof preview.suggestedAction, 'string');

  const monthlyReports = await fetch(baseUrl + '/api/business/reports', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(monthlyReports.status, 200, 'Owner must receive monthly aggregates.');
  const reportRows = await monthlyReports.json();
  assert.ok(reportRows.some((report) => report.totalScans >= 1), 'Monthly reports must include the real QR/NFC redirect.');

  const staffListBefore = await fetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  assert.equal(staffListBefore.status, 200, 'Owner may list staff.');
  assert.deepEqual(await staffListBefore.json(), [], 'New tenant starts with an empty staff roster.');
  const staffAddDenied = await fetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Staff forbidden', role: 'Atención' }),
  });
  assert.equal(staffAddDenied.status, 403, 'Staff cannot add other staff members.');
  const staffRosterCreate = await fetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador', role: 'Barista' }),
  });
  assert.equal(staffRosterCreate.status, 201, 'Owner may create a staff member.');
  const staffMember = await staffRosterCreate.json();
  assert.match(staffMember.shortCode, /^[a-z0-9]{7}$/);
  assert.equal(staffMember.scansThisMonth, 0);
  const staffRosterEdit = await fetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'PATCH', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador Editado', role: 'Encargado' }),
  });
  assert.equal(staffRosterEdit.status, 200, 'Owner may edit staff details.');
  const staffRedirect = await fetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(staffRedirect.status, 302, 'Staff QR link redirects to the business Google destination.');
  assert.equal(staffRedirect.headers.get('location'), targetUrl);
  await delay(100);
  const staffScan = await wrangler(['d1', 'execute', 'tabora-reviews-db', '--local', '--json', '--command',
    "SELECT COUNT(*) AS count FROM scans WHERE staff_id = '" + staffMember.id + "' AND is_test = 0;"]);
  assert.match(staffScan, /"count":\s*1/, 'Staff QR scan must be attributed to that staff member.');
  const staffListAfter = await fetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  const staffMembers = await staffListAfter.json();
  assert.equal(staffMembers[0].scansThisMonth, 1, 'Staff monthly count must come from real scans.');
  const staffDelete = await fetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'DELETE', headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(staffDelete.status, 200, 'Owner may deactivate staff without deleting historical scans.');
  const inactiveStaffRedirect = await fetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(inactiveStaffRedirect.status, 404, 'Inactive staff QR must stop redirecting.');

  const defaultReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(defaultReportSettings.status, 200, 'Owner may read report preferences.');
  assert.equal((await defaultReportSettings.json()).deliveryDay, 'monday');

  const staffReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ deliveryDay: 'friday' }),
  });
  assert.equal(staffReportSettings.status, 403, 'Staff must not change report delivery preferences.');

  const updateReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ deliveryDay: 'friday', deliveryHour: '10:30', channel: 'email', emailRecipient: 'reports@example.test' }),
  });
  assert.equal(updateReportSettings.status, 200, 'Owner may save report preferences. Response: ' + await updateReportSettings.clone().text());
  const savedReportSettings = await updateReportSettings.json();
  assert.equal(savedReportSettings.deliveryDay, 'friday');
  assert.equal(savedReportSettings.deliveryHour, '10:30');

  const invalidReportSettings = await fetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ channel: 'whatsapp', whatsappPhone: 'not-a-phone' }),
  });
  assert.equal(invalidReportSettings.status, 400, 'Invalid WhatsApp numbers must be rejected.');

  queryHasPass("UPDATE cartels SET nfc_enabled = 0 WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT nfc_enabled FROM cartels WHERE id = 'qa-smoke-cartel') = 0 THEN 'PASS' ELSE 'FAIL' END;");
  const disabledNfc = await fetch(baseUrl + '/r/' + shortCode + '?via=nfc', { redirect: 'manual' });
  assert.equal(disabledNfc.status, 404, 'Disabled NFC channel must not redirect.');

  queryHasPass("UPDATE cartels SET target_url = 'https://example.invalid/review' WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT target_url FROM cartels WHERE id = 'qa-smoke-cartel') = 'https://example.invalid/review' THEN 'PASS' ELSE 'FAIL' END;");
  const unsafeDestination = await fetch(baseUrl + '/r/' + shortCode + '?via=qr', { redirect: 'manual' });
  assert.equal(unsafeDestination.status, 404, 'A non-Google destination must never redirect.');

  console.log('Worker smoke tests passed: auth, CSRF, tenant isolation, owner/staff/platform-admin permissions, business alerts, real weekly/monthly reports, report settings, metrics, QR/NFC redirects and destination validation.');
} finally {
  worker.kill('SIGTERM');
  await delay(300);
}
