-- Fixes found in the 2026-12-07 audit (docs/AUDITORIA_2026-12-07.md, B1-B3).
-- Covered by supabase/tests/100_reviews_behaviour.sql.

-- B1. Cartel writes are server-only since 20261205000255, but the guard trigger
-- still asked auth.uid() for a business_owner role. The Worker writes with the
-- service role (no JWT subject), so every destination change and every
-- replacement failed. Ownership stays immutable for everyone; the short code
-- may only change while a cartel is being archived as replaced.
create or replace function private.guard_cartel_update()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.id is distinct from old.id
  or new.tenant_id is distinct from old.tenant_id
  or new.business_id is distinct from old.business_id
  or new.manufacturer_id is distinct from old.manufacturer_id
  or new.created_at is distinct from old.created_at
  or (old.lineage_id is not null and new.lineage_id is distinct from old.lineage_id) then
    raise exception 'Cartel identity and ownership fields are immutable';
  end if;

  if new.short_code is distinct from old.short_code
  and not (old.status = 'active' and new.status = 'replaced') then
    raise exception 'Cartel identity and ownership fields are immutable';
  end if;

  -- Server-side writes (service role, no JWT subject) were authorized by the Worker.
  if (select auth.uid()) is not null
  and new.target_url is distinct from old.target_url
  and not private.has_tenant_role(old.business_id, array['business_owner']) then
    raise exception 'Only the business owner can change the Google destination';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_cartel_update() from public, anon, authenticated;

-- B2 + B3. "select i into invitation" put the whole row into invitation.id, so no
-- invitation could ever be accepted; after that, OUT columns named tenant_id /
-- business_id made the queries ambiguous. Variables are now prefixed with v_.
create or replace function public.accept_tenant_invitation(
  p_token_hash text,
  p_user_id uuid
)
returns table(tenant_id text, role text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_invitation public.tenant_invitations%rowtype;
  v_tenant_type text;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_user_id is null then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_token_hash, 0));

  if not exists (
    select 1 from auth.users u join public.profiles p on p.id = u.id
    where u.id = p_user_id and u.email_confirmed_at is not null and p.email_verified_at is not null
  ) then
    return;
  end if;

  select i.* into v_invitation
  from public.tenant_invitations i
  join public.tenants t on t.id = i.tenant_id
  where i.token_hash = p_token_hash
    and i.used_at is null
    and i.revoked_at is null
    and i.expires_at > now()
    and t.status = 'active'
  for update of i;
  if not found then return; end if;

  -- Manufacturer -> business invitations have their own RPC. Never downgrade them.
  if v_invitation.role = 'business_owner' then return; end if;

  select t.type into v_tenant_type from public.tenants t where t.id = v_invitation.tenant_id;
  if (v_invitation.role = 'business_staff' and v_tenant_type is distinct from 'business')
    or (v_invitation.role in ('manufacturer_staff', 'manufacturer_viewer') and v_tenant_type is distinct from 'manufacturer') then
    return;
  end if;

  update public.tenant_invitations i
    set used_at = now(), used_by_user_id = p_user_id
  where i.id = v_invitation.id and i.used_at is null and i.revoked_at is null and i.expires_at > now();
  if not found then return; end if;

  insert into public.memberships as m (user_id, tenant_id, role)
    values (p_user_id, v_invitation.tenant_id, v_invitation.role)
    on conflict on constraint memberships_pkey do nothing;

  return query select v_invitation.tenant_id, v_invitation.role;
end;
$$;
revoke all on function public.accept_tenant_invitation(text, uuid) from public, anon, authenticated;
grant execute on function public.accept_tenant_invitation(text, uuid) to service_role;

create or replace function public.accept_manufacturer_business_invitation(
  p_token_hash text,
  p_user_id uuid,
  p_business_name text default null
)
returns table(tenant_id text, cartel_id text, short_code text, manufacturer_name text, business_name text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_invitation public.tenant_invitations%rowtype;
  v_manufacturer public.tenants%rowtype;
  v_business public.tenants%rowtype;
  v_user_email text;
  v_business_id text;
  v_business_label text;
  v_business_slug text;
  v_destination text;
  v_cartel_id text;
  v_short_code text;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_user_id is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_token_hash, 0));

  select u.email into v_user_email
  from auth.users u join public.profiles p on p.id = u.id
  where u.id = p_user_id and u.email_confirmed_at is not null and p.email_verified_at is not null;
  if v_user_email is null then return; end if;

  select i.* into v_invitation from public.tenant_invitations i
  where i.token_hash = p_token_hash and i.role = 'business_owner'
    and i.used_at is null and i.revoked_at is null and i.expires_at > now()
  for update;
  if not found then return; end if;

  select t.* into v_manufacturer from public.tenants t
  where t.id = v_invitation.tenant_id and t.type = 'manufacturer' and t.status = 'active'
  for update;
  if not found then return; end if;

  select t.* into v_business
  from public.memberships m join public.tenants t on t.id = m.tenant_id
  where m.user_id = p_user_id and m.role = 'business_owner'
    and t.type = 'business' and t.status = 'active'
  order by m.created_at asc limit 1
  for update of t;

  if v_business.id is null then
    -- A collaborator of some business cannot create or claim one through an owner link.
    if exists (
      select 1 from public.memberships m join public.tenants t on t.id = m.tenant_id
      where m.user_id = p_user_id and m.role = 'business_staff' and t.type = 'business' and t.status = 'active'
    ) then return; end if;
    if p_business_name is null or length(trim(p_business_name)) < 2 or length(trim(p_business_name)) > 120 then return; end if;

    v_business_id := gen_random_uuid()::text;
    v_business_label := trim(p_business_name);
    v_business_slug := coalesce(nullif(trim(both '-' from regexp_replace(lower(v_business_label), '[^a-z0-9]+', '-', 'g')), ''), 'comercio')
      || '-' || substr(replace(v_business_id, '-', ''), 1, 8);
    insert into public.tenants(id, type, name, slug, contact_email, status, manufacturer_id)
      values (v_business_id, 'business', v_business_label, v_business_slug, lower(v_user_email), 'active', v_manufacturer.id);
    insert into public.memberships(user_id, tenant_id, role) values (p_user_id, v_business_id, 'business_owner');
  else
    v_business_id := v_business.id;
    v_business_label := v_business.name;
    if v_business.manufacturer_id is not null and v_business.manufacturer_id <> v_manufacturer.id then return; end if;
    if exists (
      select 1 from public.cartels c
      where c.business_id = v_business_id and c.manufacturer_id is not null and c.manufacturer_id <> v_manufacturer.id
    ) then return; end if;
    update public.tenants t set manufacturer_id = v_manufacturer.id, updated_at = now()
    where t.id = v_business_id and (t.manufacturer_id is null or t.manufacturer_id = v_manufacturer.id);
    if not found then return; end if;
  end if;

  v_destination := nullif(trim(v_business.review_url), '');
  if v_destination is null then
    select c.target_url into v_destination from public.cartels c
    where c.business_id = v_business_id and c.status = 'active'
    order by c.created_at desc limit 1;
  end if;
  v_destination := coalesce(nullif(trim(v_destination), ''), 'https://www.google.com/maps');

  v_short_code := null;
  for attempt in 1..12 loop
    v_short_code := lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7));
    exit when not exists (select 1 from public.cartels c where c.short_code = v_short_code)
      and not exists (select 1 from public.business_staff s where s.short_code = v_short_code);
    v_short_code := null;
  end loop;
  if v_short_code is null then raise exception 'SHORT_CODE_GENERATION_FAILED'; end if;

  update public.tenant_invitations i set used_at = now(), used_by_user_id = p_user_id
  where i.id = v_invitation.id and i.used_at is null and i.revoked_at is null and i.expires_at > now();
  if not found then return; end if;

  v_cartel_id := gen_random_uuid()::text;
  insert into public.cartels(id, tenant_id, business_id, manufacturer_id, short_code, name, location_description,
    target_url, status, nfc_enabled, qr_enabled, lineage_id)
  values (v_cartel_id, v_business_id, v_business_id, v_manufacturer.id, v_short_code, 'Cartel nuevo', '',
    v_destination, 'active', true, true, v_cartel_id);

  return query select v_business_id, v_cartel_id, v_short_code, v_manufacturer.name, v_business_label;
end;
$$;
revoke all on function public.accept_manufacturer_business_invitation(text, uuid, text) from public, anon, authenticated;
grant execute on function public.accept_manufacturer_business_invitation(text, uuid, text) to service_role;
