-- Mark dashboard-generated test scans so they never pollute real visitor analytics.
ALTER TABLE scans ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0,1));
CREATE INDEX IF NOT EXISTS idx_scans_cartel_test_created ON scans(cartel_id, is_test, created_at);
