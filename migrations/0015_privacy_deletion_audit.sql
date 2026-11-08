-- Minimal audit trail for completed privacy deletion requests. No direct identifiers are retained.
CREATE TABLE IF NOT EXISTS privacy_deletion_audit (
  id TEXT PRIMARY KEY,
  user_id_hash TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL CHECK (status IN ('completed'))
);
CREATE INDEX IF NOT EXISTS idx_privacy_deletion_completed
  ON privacy_deletion_audit(completed_at DESC);
