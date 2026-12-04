-- Align database permissions with the product's role rules.
drop policy if exists profiles_select_platform_admin on public.profiles;
create policy profiles_select_platform_admin on public.profiles
for select to authenticated using (private.is_platform_admin());

drop policy if exists cartels_insert_business on public.cartels;
create policy cartels_insert_business on public.cartels
for insert to authenticated
with check (private.has_tenant_role(business_id,array['business_owner']));

create or replace function private.guard_cartel_update()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.id is distinct from old.id
 or new.tenant_id is distinct from old.tenant_id
 or new.business_id is distinct from old.business_id
 or new.manufacturer_id is distinct from old.manufacturer_id
 or new.short_code is distinct from old.short_code
 or new.lineage_id is distinct from old.lineage_id
 or new.created_at is distinct from old.created_at then
   raise exception 'Cartel identity and ownership fields are immutable';
 end if;
 if new.target_url is distinct from old.target_url
 and not private.has_tenant_role(old.business_id,array['business_owner']) then
   raise exception 'Only the business owner can change the Google destination';
 end if;
 return new;
end;
$$;

drop policy if exists tenant_invitations_admin_insert on public.tenant_invitations;
create policy tenant_invitations_admin_insert on public.tenant_invitations
for insert to authenticated
with check (
 created_by_user_id=(select auth.uid())
 and exists (
   select 1 from public.tenants t
   where t.id=tenant_id and (
     (t.type='business' and role='business_staff'
       and private.has_tenant_role(t.id,array['business_owner']))
     or
     (t.type='manufacturer' and role in ('manufacturer_staff','manufacturer_viewer','business_owner')
       and private.has_tenant_role(t.id,array['manufacturer_admin']))
   )
 )
);
