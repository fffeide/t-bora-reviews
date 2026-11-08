CREATE TABLE IF NOT EXISTS platform_audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('tenant_suspended','tenant_restored')),
  target_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_platform_audit_target_created
  ON platform_audit_logs(target_tenant_id, created_at DESC);
