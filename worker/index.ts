import { Hono } from 'hono';
import { registerAuthRoutes } from './auth';

type Env = {
  DB: D1Database;
  KV: KVNamespace;
  ASSETS: Fetcher;
  RESEND_API_KEY?: string;
  MAIL_FROM_REVIEWS?: string;
  MAIL_FROM_SECURITY?: string;
  APP_BASE_URL?: string;
};

const app = new Hono<{ Bindings: Env }>();

registerAuthRoutes(app);

app.get('/healthz', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').first();
    return c.json({ status: 'ok', database: 'ok' });
  } catch {
    return c.json({ status: 'degraded', database: 'unavailable' }, 503);
  }
});

app.get('/api/healthz', async (c) => c.redirect('/healthz', 307));

function isAllowedReviewDestination(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'google.com' || host.endsWith('.google.com') ||
      host === 'maps.app.goo.gl' || host === 'g.page';
  } catch {
    return false;
  }
}

async function redirectCartel(c: any, shortCode: string) {
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(shortCode)) {
    return c.text('Cartel no encontrado', 404);
  }
  const cartel = await c.env.DB.prepare(
    "SELECT id, target_url FROM cartels WHERE short_code = ? AND status = 'active' LIMIT 1"
  ).bind(shortCode).first<{ id: string; target_url: string }>();
  if (!cartel || !isAllowedReviewDestination(cartel.target_url)) {
    return c.text('Cartel no encontrado', 404);
  }
  c.executionCtx.waitUntil(
    c.env.DB.prepare(
      "INSERT INTO scans (id, cartel_id, channel, created_at) VALUES (?, ?, 'unknown', datetime('now'))"
    ).bind(crypto.randomUUID(), cartel.id).run().catch(() => undefined)
  );
  return c.redirect(cartel.target_url, 302, {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
}

app.get('/r/:shortCode', (c) => redirectCartel(c, c.req.param('shortCode')));

// El dominio r.tabora.ar usa el código directamente en la raíz: r.tabora.ar/abc123.
app.get('/:shortCode', (c) => {
  if (new URL(c.req.url).hostname !== 'r.tabora.ar') return c.env.ASSETS.fetch(c.req.raw);
  return redirectCartel(c, c.req.param('shortCode'));
});

app.all('/api/*', (c) => c.json({
  error: {
    code: 'API_NOT_READY',
    message: 'Este módulo todavía no está habilitado. No se guardaron cambios.',
  },
}, 503));

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
