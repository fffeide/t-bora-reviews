-- Tighten column privileges and keep provider credentials server-only.
revoke update on public.profiles from authenticated;
grant update(display_name) on public.profiles to authenticated;

revoke update on public.tenants from authenticated;
grant update(name,contact_email,phone,review_url,brand_color,brand_logo,address,category,city,website)
on public.tenants to authenticated;

revoke update on public.cartels from authenticated;
grant update(name,location_description,target_url,status,nfc_enabled,qr_enabled,
 replaced_by_cartel_id,replaced_cartel_id,replacement_reason,deleted_at,updated_at)
on public.cartels to authenticated;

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
 and not private.has_tenant_role(old.business_id,array['business_owner','business_staff']) then
   raise exception 'Only the business can change the Google destination';
 end if;
 return new;
end;
$$;
revoke all on function private.guard_cartel_update() from public,anon,authenticated;
create trigger guard_cartel_update before update on public.cartels
for each row execute function private.guard_cartel_update();

revoke update on public.business_staff from authenticated;
grant update(name,role,active,updated_at) on public.business_staff to authenticated;

revoke update on public.business_alerts from authenticated;
grant update(read_at) on public.business_alerts to authenticated;

revoke update on public.business_report_settings from authenticated;
grant update(delivery_day,delivery_hour,channel,email_recipient,whatsapp_phone,updated_at)
on public.business_report_settings to authenticated;

drop policy if exists google_business_connections_business_select on public.google_business_connections;
drop policy if exists google_business_connections_business_update on public.google_business_connections;
revoke all on public.google_business_connections from authenticated;

revoke update on public.tenant_invitations from authenticated;
grant update(revoked_at) on public.tenant_invitations to authenticated;
drop policy if exists tenant_invitations_admin_insert on public.tenant_invitations;
create policy tenant_invitations_admin_insert on public.tenant_invitations for insert to authenticated
with check (
 created_by_user_id=(select auth.uid())
 and private.has_tenant_role(tenant_id,array['manufacturer_admin','business_owner'])
);

-- Provider tokens, OAuth state, platform writes and privacy audit remain server-only.
