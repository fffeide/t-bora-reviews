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

-- Extend OTP purpose and bind invitation challenges to a single invitation.
CREATE TABLE email_otp_challenges_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify','login','invite')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  invitation_id TEXT REFERENCES tenant_invitations(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO email_otp_challenges_new
  (id, user_id, email, code_hash, purpose, attempts, expires_at, used_at, created_at)
  SELECT id, user_id, email, code_hash, purpose, attempts, expires_at, used_at, created_at
  FROM email_otp_challenges;
DROP TABLE email_otp_challenges;
ALTER TABLE email_otp_challenges_new RENAME TO email_otp_challenges;
CREATE INDEX IF NOT EXISTS idx_email_otp_email_expiry
  ON email_otp_challenges(email, expires_at, used_at, created_at);
CREATE INDEX IF NOT EXISTS idx_email_otp_user_created
  ON email_otp_challenges(user_id, created_at);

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

CREATE INDEX IF NOT EXISTS idx_memberships_tenant_user_role
  ON memberships(tenant_id, user_id, role);
