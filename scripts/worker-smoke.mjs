import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const baseUrl = 'http://127.0.0.1:8787';
const targetUrl = 'https://search.google.com/local/writereview?placeid=QA_SMOKE_TEST';
const shortCode = 'qaQR01';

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

const worker = spawn('npx', [
  'wrangler', 'dev', '--local', '--var', 'COOKIE_INSECURE:1',
  '--ip', '127.0.0.1', '--port', '8787',
], { stdio: 'ignore' });

try {
  wrangler(['d1', 'migrations', 'apply', 'tabora-reviews-db', '--local']);
  wrangler([
    'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
    "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES ('qa-smoke-tenant', 'business', 'QA Smoke', 'qa-smoke', 'qa@example.test', 'active'); " +
    "INSERT INTO cartels (id, tenant_id, business_id, short_code, name, target_url, status, nfc_enabled, qr_enabled, lineage_id) VALUES ('qa-smoke-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', '" + shortCode + "', 'QA Smoke Cartel', '" + targetUrl + "', 'active', 1, 1, 'qa-smoke-cartel');",
  ]);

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
    headers: {
      'Content-Type': 'application/json',
      Origin: baseUrl,
    },
    body: JSON.stringify({}),
  });
  assert.equal(invalidRegistration.status, 400, 'Registration must validate input before creating an account.');

  const directLogin = await fetch(baseUrl + '/api/auth/login-direct', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: baseUrl,
    },
    body: JSON.stringify({ email: 'qa@example.test', role: 'business_owner' }),
  });
  assert.equal(directLogin.status, 403, 'Demo direct login must remain disabled.');

  for (const channel of ['qr', 'nfc']) {
    const response = await fetch(baseUrl + '/r/' + shortCode + '?via=' + channel, { redirect: 'manual' });
    assert.equal(response.status, 302, channel.toUpperCase() + ' link should redirect.');
    assert.equal(response.headers.get('location'), targetUrl, 'Redirect destination must match the stored Google URL.');
    assert.equal(response.headers.get('cache-control'), 'no-store', 'Redirect must not be cached.');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer', 'Redirect must not leak referrers.');
  }

  queryHasPass("UPDATE cartels SET nfc_enabled = 0 WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT nfc_enabled FROM cartels WHERE id = 'qa-smoke-cartel') = 0 THEN 'PASS' ELSE 'FAIL' END;");
  const disabledNfc = await fetch(baseUrl + '/r/' + shortCode + '?via=nfc', { redirect: 'manual' });
  assert.equal(disabledNfc.status, 404, 'Disabled NFC channel must not redirect.');

  queryHasPass("UPDATE cartels SET target_url = 'https://example.invalid/review' WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT target_url FROM cartels WHERE id = 'qa-smoke-cartel') = 'https://example.invalid/review' THEN 'PASS' ELSE 'FAIL' END;");
  const unsafeDestination = await fetch(baseUrl + '/r/' + shortCode + '?via=qr', { redirect: 'manual' });
  assert.equal(unsafeDestination.status, 404, 'A non-Google destination must never redirect.');

  console.log('Worker smoke tests passed: health, auth guards, CSRF, QR/NFC redirects, channel state and destination validation.');
} finally {
  worker.kill('SIGTERM');
  await delay(300);
}
