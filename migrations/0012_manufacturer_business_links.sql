-- Vinculación explícita entre fabricantes y comercios para el panel de Reviews.
ALTER TABLE tenants ADD COLUMN manufacturer_id TEXT REFERENCES tenants(id);
CREATE INDEX IF NOT EXISTS idx_tenants_manufacturer ON tenants(manufacturer_id, type, status);
