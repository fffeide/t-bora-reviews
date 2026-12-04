-- Keep privileged identity, audit, auth-state and analytics writes server-side.
-- RLS remains the row-level boundary; SQL grants are the table/operation boundary.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.profiles FROM anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE (display_name) ON TABLE public.profiles TO authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.memberships FROM anon, authenticated;
GRANT SELECT ON TABLE public.memberships TO authenticated;

REVOKE ALL ON TABLE public.google_oauth_states FROM anon, authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.google_review_metrics FROM anon, authenticated;
GRANT SELECT ON TABLE public.google_review_metrics TO authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.platform_audit_logs FROM anon, authenticated;
GRANT SELECT ON TABLE public.platform_audit_logs TO authenticated;

REVOKE ALL ON TABLE public.privacy_deletion_audit FROM anon, authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.scans FROM anon, authenticated;
GRANT SELECT ON TABLE public.scans TO authenticated;

REVOKE INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.tenants FROM anon, authenticated;
REVOKE INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.cartels FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.business_alerts FROM anon, authenticated;
GRANT SELECT ON TABLE public.business_alerts TO authenticated;
GRANT UPDATE (read_at) ON TABLE public.business_alerts TO authenticated;
