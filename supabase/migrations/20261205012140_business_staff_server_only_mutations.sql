-- Staff codes and memberships are mutated only by the authenticated Worker.
drop policy if exists business_staff_insert on public.business_staff;
drop policy if exists business_staff_update on public.business_staff;

revoke insert, update, delete on public.business_staff from anon, authenticated;
grant select on public.business_staff to authenticated;
grant all privileges on public.business_staff to service_role;
