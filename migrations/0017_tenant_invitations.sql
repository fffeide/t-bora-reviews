-- One-time, expiring tenant invitations. The inviter selects the role; the recipient cannot alter it.
CREATE TABLE IF NOT EXISTS tenant_invitations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('business_staff','manufacturer_staff','manufacturer_viewer')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by_user_id TEXT REFERENCES users(id),
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_tenant_created
  ON tenant_invitations(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_expiry
  ON tenant_invitations(expires_at, used_at, revoked_at);

ALTER TABLE email_otp_challenges
  ADD COLUMN invitation_id TEXT REFERENCES tenant_invitations(id);

-- Extend membership roles without weakening the existing role allowlist.
CREATE TABLE memberships_new (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'platform_admin','manufacturer_admin','manufacturer_staff','manufacturer_viewer',
    'distributor_admin','seller_admin','business_owner','business_staff'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, tenant_id)
);
INSERT INTO memberships_new (user_id, tenant_id, role, created_at)
  SELECT user_id, tenant_id, role, created_at FROM memberships;
DROP TABLE memberships;
ALTER TABLE memberships_new RENAME TO memberships;
