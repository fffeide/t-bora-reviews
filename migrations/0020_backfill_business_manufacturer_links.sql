-- Restore the commerce-level manufacturer relationship for businesses that
-- accepted a manufacturer's cartel before that relationship was persisted on tenants.
-- Only backfill when all existing manufacturer-supplied cartels point to one manufacturer.
UPDATE tenants
SET manufacturer_id = (
  SELECT MIN(c.manufacturer_id)
  FROM cartels c
  WHERE c.business_id = tenants.id
    AND c.manufacturer_id IS NOT NULL
    AND c.status NOT IN ('trash', 'replaced')
)
WHERE tenants.type = 'business'
  AND tenants.manufacturer_id IS NULL
  AND (
    SELECT COUNT(DISTINCT c.manufacturer_id)
    FROM cartels c
    WHERE c.business_id = tenants.id
      AND c.manufacturer_id IS NOT NULL
      AND c.status NOT IN ('trash', 'replaced')
  ) = 1;
