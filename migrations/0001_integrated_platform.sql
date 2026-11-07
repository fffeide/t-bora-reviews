-- Tábora: esquema inicial para Reviews + Mercado Tábora.
-- Una sola plataforma y una sola identidad; los módulos comparten tenant_id
-- y se separan por permisos y dominio. La autorización se valida en el Worker:
-- D1 no ofrece Row-Level Security nativa.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('platform','manufacturer','distributor','seller','business')),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  contact_email TEXT NOT NULL,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS memberships (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'platform_admin','manufacturer_admin','distributor_admin',
    'seller_admin','business_owner','business_staff'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, tenant_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS magic_link_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cartels (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  business_id TEXT NOT NULL REFERENCES tenants(id),
  manufacturer_id TEXT REFERENCES tenants(id),
  short_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  location_description TEXT,
  target_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','replaced','trash')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  cartel_id TEXT NOT NULL REFERENCES cartels(id),
  channel TEXT NOT NULL DEFAULT 'unknown' CHECK (channel IN ('nfc','qr','unknown')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cartels_business ON cartels(business_id, status);
CREATE INDEX IF NOT EXISTS idx_scans_cartel_created ON scans(cartel_id, created_at);

-- Catálogo mayorista de Mercado Tábora. El precio publicado es el precio
-- mayorista; el vendedor define su precio de reventa fuera de este registro.
CREATE TABLE IF NOT EXISTS marketplace_listings (
  id TEXT PRIMARY KEY,
  publisher_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  product_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'carteles',
  unit_price_ars INTEGER NOT NULL CHECK (unit_price_ars >= 0),
  min_quantity INTEGER NOT NULL DEFAULT 1 CHECK (min_quantity >= 1),
  stock_quantity INTEGER CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
  lead_time_days INTEGER CHECK (lead_time_days IS NULL OR lead_time_days >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','paused','archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS marketplace_price_tiers (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
  min_quantity INTEGER NOT NULL CHECK (min_quantity >= 1),
  unit_price_ars INTEGER NOT NULL CHECK (unit_price_ars >= 0),
  UNIQUE (listing_id, min_quantity)
);

CREATE TABLE IF NOT EXISTS wholesale_orders (
  id TEXT PRIMARY KEY,
  buyer_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  seller_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','processing','shipped','completed','cancelled')),
  currency TEXT NOT NULL DEFAULT 'ARS' CHECK (currency = 'ARS'),
  subtotal_ars INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_ars >= 0),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS wholesale_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES wholesale_orders(id) ON DELETE CASCADE,
  listing_id TEXT NOT NULL REFERENCES marketplace_listings(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price_ars INTEGER NOT NULL CHECK (unit_price_ars >= 0),
  line_total_ars INTEGER NOT NULL CHECK (line_total_ars >= 0)
);

CREATE INDEX IF NOT EXISTS idx_listings_status ON marketplace_listings(status, created_at);
CREATE INDEX IF NOT EXISTS idx_listings_publisher ON marketplace_listings(publisher_tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON wholesale_orders(buyer_tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON wholesale_orders(seller_tenant_id, created_at);
