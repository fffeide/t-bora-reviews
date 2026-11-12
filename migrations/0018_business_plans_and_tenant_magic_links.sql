-- Business plan access and tenant-scoped magic links.
ALTER TABLE tenants ADD COLUMN plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro'));
ALTER TABLE tenants ADD COLUMN trial_ends_at TEXT;

-- A manufacturer activation link must open the exact business space it was issued for,
-- including when the recipient already has other Tábora memberships.
ALTER TABLE magic_link_tokens ADD COLUMN tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_magic_link_tokens_tenant_expiry
  ON magic_link_tokens(tenant_id, expires_at, used_at);
