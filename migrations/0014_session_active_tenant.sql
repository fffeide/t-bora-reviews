-- Bind every authenticated session to exactly one tenant context.
-- D1 has no native RLS: the Worker enforces isolation by joining the selected
-- tenant to the user's membership on every authenticated identity lookup.
ALTER TABLE sessions ADD COLUMN active_tenant_id TEXT REFERENCES tenants(id);

-- Preserve existing sessions by selecting one valid membership deterministically.
-- Users with multiple memberships can switch through /api/auth/active-tenant.
UPDATE sessions
SET active_tenant_id = (
  SELECT m.tenant_id
  FROM memberships m
  JOIN tenants t ON t.id = m.tenant_id
  WHERE m.user_id = sessions.user_id
    AND t.status = 'active'
  ORDER BY
    CASE m.role
      WHEN 'platform_admin' THEN 0
      WHEN 'manufacturer_admin' THEN 1
      WHEN 'distributor_admin' THEN 2
      WHEN 'seller_admin' THEN 3
      WHEN 'business_owner' THEN 4
      WHEN 'business_staff' THEN 5
      ELSE 99
    END,
    m.created_at ASC,
    m.tenant_id ASC
  LIMIT 1
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active_tenant
  ON sessions(user_id, active_tenant_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_memberships_tenant_user_role
  ON memberships(tenant_id, user_id, role);
