-- Google Business Profile OAuth and aggregate review cache. D1 has no native RLS; Worker enforces tenant scope.
CREATE TABLE IF NOT EXISTS google_oauth_states (
 state_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 code_verifier_ciphertext TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 used_at TEXT,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_google_oauth_states_expires ON google_oauth_states(expires_at,used_at);
CREATE TABLE IF NOT EXISTS google_business_connections (
 tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 connected_by_user_id TEXT NOT NULL REFERENCES users(id),
 google_account_name TEXT,
 google_location_name TEXT,
 google_location_title TEXT,
 refresh_token_ciphertext TEXT NOT NULL,
 scopes TEXT NOT NULL,
 connected_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS google_review_metrics (
 tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 average_rating REAL,
 total_review_count INTEGER NOT NULL DEFAULT 0 CHECK(total_review_count>=0),
 fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);
