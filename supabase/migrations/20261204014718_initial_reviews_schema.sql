-- Tábora Reviews baseline schema for Supabase.
-- Preserve D1 text IDs/short codes; map legacy users to Supabase Auth UUIDs.
-- No production data is copied by this migration.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 legacy_user_id text unique,
 email text not null,
 display_name text not null default '',
 email_verified_at timestamptz,
 has_seen_onboarding boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table public.tenants (
 id text primary key,
 type text not null check(type in ('platform','manufacturer','business')),
 name text not null, slug text not null unique, contact_email text not null,
 phone text, status text not null default 'active' check(status in ('active','paused','suspended')),
 plan text not null default 'free' check(plan in ('free','pro')),
 trial_ends_at timestamptz, review_url text, brand_color text, brand_logo text,
 manufacturer_id text references public.tenants(id),
 address text, category text, city text, website text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.memberships (
 user_id uuid not null references public.profiles(id) on delete cascade,
 tenant_id text not null references public.tenants(id) on delete cascade,
 role text not null check(role in ('platform_admin','manufacturer_admin','manufacturer_staff','manufacturer_viewer','business_owner','business_staff')),
 created_at timestamptz not null default now(), primary key(user_id,tenant_id)
);
create index memberships_tenant_user_role_idx on public.memberships(tenant_id,user_id,role);
create index tenants_manufacturer_type_status_idx on public.tenants(manufacturer_id,type,status);

create table public.cartels (
 id text primary key, tenant_id text not null references public.tenants(id),
 business_id text not null references public.tenants(id), manufacturer_id text references public.tenants(id),
 short_code text not null unique, name text not null, location_description text, target_url text not null,
 status text not null default 'active' check(status in ('active','inactive','replaced','trash')),
 nfc_enabled boolean not null default true, qr_enabled boolean not null default true,
 lineage_id text, replaced_by_cartel_id text references public.cartels(id),
 replaced_cartel_id text references public.cartels(id), replacement_reason text, deleted_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index cartels_business_status_idx on public.cartels(business_id,status);
create index cartels_lineage_idx on public.cartels(business_id,lineage_id,status);
create index cartels_manufacturer_status_idx on public.cartels(manufacturer_id,status);

create table public.business_staff (
 id text primary key, tenant_id text not null references public.tenants(id) on delete cascade,
 name text not null, role text not null default 'Atención', short_code text not null unique,
 active boolean not null default true, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index business_staff_tenant_active_idx on public.business_staff(tenant_id,active,created_at);

create table public.scans (
 id text primary key, cartel_id text not null references public.cartels(id),
 channel text not null default 'unknown' check(channel in ('nfc','qr','unknown')),
 staff_id text references public.business_staff(id) on delete set null,
 is_test boolean not null default false, created_at timestamptz not null default now()
);
create index scans_cartel_created_idx on public.scans(cartel_id,created_at);
create index scans_cartel_test_created_idx on public.scans(cartel_id,is_test,created_at);
create index scans_staff_created_idx on public.scans(staff_id,created_at);

create table public.business_alerts (
 id text primary key, tenant_id text not null references public.tenants(id) on delete cascade,
 type text not null check(type in ('link_broken','inactivity','first_scan')),
 title text not null, message text not null,
 severity text not null check(severity in ('info','warning','critical')),
 dedupe_key text not null unique, read_at timestamptz, created_at timestamptz not null default now()
);
create index business_alerts_tenant_created_idx on public.business_alerts(tenant_id,created_at desc);

create table public.business_report_settings (
 tenant_id text primary key references public.tenants(id) on delete cascade,
 delivery_day text not null default 'monday' check(delivery_day in ('monday','friday','sunday')),
 delivery_hour text not null default '09:00',
 channel text not null default 'email' check(channel in ('email','whatsapp','both')),
 email_recipient text not null default '', whatsapp_phone text not null default '',
 updated_at timestamptz not null default now()
);

create table public.google_oauth_states (
 state_hash text primary key, user_id uuid not null references public.profiles(id) on delete cascade,
 tenant_id text not null references public.tenants(id) on delete cascade,
 code_verifier_ciphertext text not null, expires_at timestamptz not null, used_at timestamptz,
 created_at timestamptz not null default now()
);
create index google_oauth_states_expiry_idx on public.google_oauth_states(expires_at,used_at);

create table public.google_business_connections (
 tenant_id text primary key references public.tenants(id) on delete cascade,
 connected_by_user_id uuid not null references public.profiles(id),
 google_account_name text, google_location_name text, google_location_title text,
 refresh_token_ciphertext text not null, scopes text not null,
 connected_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.google_review_metrics (
 tenant_id text primary key references public.tenants(id) on delete cascade,
 average_rating numeric(3,2), total_review_count integer not null default 0 check(total_review_count>=0),
 fetched_at timestamptz not null default now()
);

create table public.tenant_invitations (
 id text primary key, tenant_id text not null references public.tenants(id) on delete cascade,
 created_by_user_id uuid not null references public.profiles(id),
 role text not null check(role in ('business_staff','manufacturer_staff','manufacturer_viewer','business_owner')),
 token_hash text not null unique, expires_at timestamptz not null, used_at timestamptz,
 used_by_user_id uuid references public.profiles(id), revoked_at timestamptz,
 created_at timestamptz not null default now()
);
create index tenant_invitations_tenant_created_idx on public.tenant_invitations(tenant_id,created_at desc);
create index tenant_invitations_expiry_idx on public.tenant_invitations(expires_at,used_at,revoked_at);

create table public.platform_audit_logs (
 id text primary key, actor_user_id uuid not null references public.profiles(id),
 action text not null check(action in ('tenant_suspended','tenant_restored')),
 target_tenant_id text not null references public.tenants(id), created_at timestamptz not null default now()
);
create index platform_audit_target_created_idx on public.platform_audit_logs(target_tenant_id,created_at desc);

create table public.privacy_deletion_audit (
 id text primary key, requested_at timestamptz not null default now(),
 completed_at timestamptz not null default now(), status text not null check(status='completed')
);
create index privacy_deletion_completed_idx on public.privacy_deletion_audit(completed_at desc);

create or replace function private.has_tenant_role(target_tenant_id text, allowed_roles text[])
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.memberships m where m.user_id=(select auth.uid())
 and m.tenant_id=target_tenant_id and m.role=any(allowed_roles));
$$;
create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.memberships m where m.user_id=(select auth.uid()) and m.role='platform_admin');
$$;
revoke all on function private.has_tenant_role(text,text[]) from public,anon;
revoke all on function private.is_platform_admin() from public,anon;
grant execute on function private.has_tenant_role(text,text[]) to authenticated,service_role;
grant execute on function private.is_platform_admin() to authenticated,service_role;

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.profiles(id,email,display_name,email_verified_at)
 values(new.id,coalesce(new.email,''),coalesce(new.raw_user_meta_data->>'full_name',''),new.email_confirmed_at)
 on conflict(id) do update set email=excluded.email,
 email_verified_at=coalesce(excluded.email_verified_at,public.profiles.email_verified_at),updated_at=now();
 return new;
end;
$$;
drop trigger if exists on_auth_user_created_tabora on auth.users;
create trigger on_auth_user_created_tabora after insert or update of email,email_confirmed_at
on auth.users for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
alter table public.cartels enable row level security;
alter table public.business_staff enable row level security;
alter table public.scans enable row level security;
alter table public.business_alerts enable row level security;
alter table public.business_report_settings enable row level security;
alter table public.google_oauth_states enable row level security;
alter table public.google_business_connections enable row level security;
alter table public.google_review_metrics enable row level security;
alter table public.tenant_invitations enable row level security;
alter table public.platform_audit_logs enable row level security;
alter table public.privacy_deletion_audit enable row level security;

create policy profiles_select_self on public.profiles for select to authenticated using(id=(select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));

create policy tenants_select_member_or_manufacturer on public.tenants for select to authenticated using(
 private.is_platform_admin()
 or private.has_tenant_role(id,array['manufacturer_admin','manufacturer_staff','manufacturer_viewer','business_owner','business_staff'])
 or (manufacturer_id is not null and private.has_tenant_role(manufacturer_id,array['manufacturer_admin','manufacturer_staff','manufacturer_viewer']))
);
create policy tenants_update_admin on public.tenants for update to authenticated using(
 private.is_platform_admin() or private.has_tenant_role(id,array['manufacturer_admin','business_owner'])
) with check(private.is_platform_admin() or private.has_tenant_role(id,array['manufacturer_admin','business_owner']));
create policy memberships_select_self_or_tenant_admin on public.memberships for select to authenticated using(
 user_id=(select auth.uid()) or private.is_platform_admin()
 or private.has_tenant_role(tenant_id,array['manufacturer_admin','business_owner'])
);

create policy cartels_select_business_or_manufacturer on public.cartels for select to authenticated using(
 private.is_platform_admin()
 or private.has_tenant_role(business_id,array['business_owner','business_staff'])
 or (manufacturer_id is not null and private.has_tenant_role(manufacturer_id,array['manufacturer_admin','manufacturer_staff','manufacturer_viewer']))
);
create policy cartels_insert_business on public.cartels for insert to authenticated
with check(private.has_tenant_role(business_id,array['business_owner','business_staff']));
create policy cartels_update_business_or_recent_manufacturer on public.cartels for update to authenticated
using(private.has_tenant_role(business_id,array['business_owner','business_staff'])
 or (manufacturer_id is not null and created_at>=now()-interval '24 hours'
 and private.has_tenant_role(manufacturer_id,array['manufacturer_admin','manufacturer_staff'])))
with check(private.has_tenant_role(business_id,array['business_owner','business_staff'])
 or (manufacturer_id is not null and created_at>=now()-interval '24 hours'
 and private.has_tenant_role(manufacturer_id,array['manufacturer_admin','manufacturer_staff'])));

create policy business_staff_select on public.business_staff for select to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner','business_staff']));
create policy business_staff_insert on public.business_staff for insert to authenticated
with check(private.has_tenant_role(tenant_id,array['business_owner']));
create policy business_staff_update on public.business_staff for update to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner']))
with check(private.has_tenant_role(tenant_id,array['business_owner']));

create policy scans_select_business_only on public.scans for select to authenticated using(exists(
 select 1 from public.cartels c where c.id=scans.cartel_id
 and private.has_tenant_role(c.business_id,array['business_owner','business_staff'])
));
create policy business_alerts_select on public.business_alerts for select to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner','business_staff']));
create policy business_alerts_update on public.business_alerts for update to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner','business_staff']))
with check(private.has_tenant_role(tenant_id,array['business_owner','business_staff']));
create policy business_report_settings_select on public.business_report_settings for select to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner','business_staff']));
create policy business_report_settings_update on public.business_report_settings for update to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner']))
with check(private.has_tenant_role(tenant_id,array['business_owner']));

create policy google_oauth_states_user_select on public.google_oauth_states for select to authenticated
using(user_id=(select auth.uid()) and private.has_tenant_role(tenant_id,array['business_owner']));
create policy google_business_connections_business_select on public.google_business_connections for select to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner','business_staff']));
create policy google_business_connections_business_update on public.google_business_connections for update to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner']))
with check(private.has_tenant_role(tenant_id,array['business_owner']));
create policy google_review_metrics_business_select on public.google_review_metrics for select to authenticated
using(private.has_tenant_role(tenant_id,array['business_owner','business_staff']));

create policy tenant_invitations_admin_select on public.tenant_invitations for select to authenticated
using(private.is_platform_admin() or private.has_tenant_role(tenant_id,array['manufacturer_admin','business_owner']));
create policy tenant_invitations_admin_insert on public.tenant_invitations for insert to authenticated
with check(private.has_tenant_role(tenant_id,array['manufacturer_admin','business_owner']));
create policy tenant_invitations_admin_update on public.tenant_invitations for update to authenticated
using(private.has_tenant_role(tenant_id,array['manufacturer_admin','business_owner']))
with check(private.has_tenant_role(tenant_id,array['manufacturer_admin','business_owner']));
create policy platform_audit_admin_select on public.platform_audit_logs for select to authenticated
using(private.is_platform_admin());

revoke all on all tables in schema public from anon;
grant select,update on public.profiles to authenticated;
grant select,update on public.tenants to authenticated;
grant select on public.memberships to authenticated;
grant select,insert,update on public.cartels to authenticated;
grant select,insert,update on public.business_staff to authenticated;
grant select on public.scans to authenticated;
grant select,update on public.business_alerts to authenticated;
grant select,update on public.business_report_settings to authenticated;
grant select on public.google_business_connections,public.google_review_metrics to authenticated;
grant select,insert,update on public.tenant_invitations to authenticated;
grant select on public.platform_audit_logs to authenticated;
grant all privileges on all tables in schema public to service_role;

alter default privileges for role postgres in schema public revoke all on tables from anon,authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public,anon,authenticated;
