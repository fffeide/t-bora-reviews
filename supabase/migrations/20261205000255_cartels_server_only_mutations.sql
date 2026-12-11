-- Cartel writes are server-only. The Worker validates the active business/manufacturer
-- membership before using the service role; authenticated clients are read-only.
drop policy if exists cartels_insert_business on public.cartels;
drop policy if exists cartels_update_business_or_recent_manufacturer on public.cartels;

revoke insert, update, delete on public.cartels from authenticated;
grant select on public.cartels to authenticated;
