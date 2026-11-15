-- Persist business review destinations and manufacturer brand settings.
ALTER TABLE tenants ADD COLUMN review_url TEXT;
ALTER TABLE tenants ADD COLUMN brand_color TEXT;
ALTER TABLE tenants ADD COLUMN brand_logo TEXT;

-- Manufacturer business links use a distinct business_owner invitation role.
-- Rebuild both related tables together so the OTP foreign key stays valid.
CREATE TABLE tenant_invitations_new (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('business_staff','manufacturer_staff','manufacturer_viewer','business_owner')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by_user_id TEXT REFERENCES users(id),
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE email_otp_challenges_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify','login','invite')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  invitation_id TEXT REFERENCES tenant_invitations_new(id),
  invitation_business_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO tenant_invitations_new
  (id, tenant_id, created_by_user_id, role, token_hash, expires_at, used_at, used_by_user_id, revoked_at, created_at)
  SELECT id, tenant_id, created_by_user_id, role, token_hash, expires_at, used_at, used_by_user_id, revoked_at, created_at
  FROM tenant_invitations;

INSERT INTO email_otp_challenges_new
  (id, user_id, email, code_hash, purpose, attempts, expires_at, used_at, invitation_id, created_at)
  SELECT id, user_id, email, code_hash, purpose, attempts, expires_at, used_at, invitation_id, created_at
  FROM email_otp_challenges;

DROP TABLE email_otp_challenges;
DROP TABLE tenant_invitations;
ALTER TABLE tenant_invitations_new RENAME TO tenant_invitations;
ALTER TABLE email_otp_challenges_new RENAME TO email_otp_challenges;

CREATE INDEX IF NOT EXISTS idx_tenant_invitations_tenant_created
  ON tenant_invitations(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_expiry
  ON tenant_invitations(expires_at, used_at, revoked_at);
CREATE INDEX IF NOT EXISTS idx_email_otp_email_expiry
  ON email_otp_challenges(email, expires_at, used_at, created_at);
CREATE INDEX IF NOT EXISTS idx_email_otp_user_created
  ON email_otp_challenges(user_id, created_at);
