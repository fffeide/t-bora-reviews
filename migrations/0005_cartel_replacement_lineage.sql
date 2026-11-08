-- Preserve cartel history across physical replacements without moving scan records.
ALTER TABLE cartels ADD COLUMN lineage_id TEXT;
ALTER TABLE cartels ADD COLUMN replaced_by_cartel_id TEXT;
ALTER TABLE cartels ADD COLUMN replaced_cartel_id TEXT;
ALTER TABLE cartels ADD COLUMN replacement_reason TEXT;
UPDATE cartels SET lineage_id = id WHERE lineage_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_cartels_lineage ON cartels(business_id, lineage_id, status);
