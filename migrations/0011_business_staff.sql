-- Staff roster and attributable staff QR scans. Historical attribution survives deactivation.
CREATE TABLE IF NOT EXISTS business_staff (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Atención',
  short_code TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_business_staff_tenant_active ON business_staff(tenant_id, active, created_at);
ALTER TABLE scans ADD COLUMN staff_id TEXT REFERENCES business_staff(id);
CREATE INDEX IF NOT EXISTS idx_scans_staff_created ON scans(staff_id, created_at);
