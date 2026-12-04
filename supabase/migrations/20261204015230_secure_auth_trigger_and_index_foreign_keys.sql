-- Auth trigger is invoked by PostgreSQL, not by API callers. Remove direct RPC execution.
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

-- Cover foreign keys used by joins, deletes and tenant/user lookups.
create index if not exists cartels_tenant_id_idx on public.cartels(tenant_id);
create index if not exists cartels_replaced_by_idx on public.cartels(replaced_by_cartel_id);
create index if not exists cartels_replaced_cartel_idx on public.cartels(replaced_cartel_id);
create index if not exists google_connections_connected_by_idx on public.google_business_connections(connected_by_user_id);
create index if not exists google_oauth_states_user_idx on public.google_oauth_states(user_id);
create index if not exists google_oauth_states_tenant_idx on public.google_oauth_states(tenant_id);
create index if not exists platform_audit_actor_idx on public.platform_audit_logs(actor_user_id);
create index if not exists tenant_invitations_created_by_idx on public.tenant_invitations(created_by_user_id);
create index if not exists tenant_invitations_used_by_idx on public.tenant_invitations(used_by_user_id);

-- Explicitly document and constrain server-only tables to service_role.
create policy google_connections_server_only on public.google_business_connections
for all to service_role using (true) with check (true);
create policy privacy_deletion_audit_server_only on public.privacy_deletion_audit
for all to service_role using (true) with check (true);
