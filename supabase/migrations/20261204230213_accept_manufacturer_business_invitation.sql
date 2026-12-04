-- Atomically accept a manufacturer-to-business invitation, create/reuse the business,
-- and issue its first physical poster. This function is server-only.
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
declare
  invitation public.tenant_invitations%rowtype;
  manufacturer public.tenants%rowtype;
  business public.tenants%rowtype;
  user_email text;
  verified_at timestamptz;
  business_id text;
  business_label text;
  business_slug text;
  destination text;
  new_cartel_id text;
  new_short_code text;
  attempt integer;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_user_id is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_token_hash, 0));

  select u.email, u.email_confirmed_at into user_email, verified_at
  from auth.users u join public.profiles p on p.id = u.id
  where u.id = p_user_id and u.email_confirmed_at is not null and p.email_verified_at is not null;
  if verified_at is null then return; end if;

  select i into invitation from public.tenant_invitations i
  where i.token_hash = p_token_hash and i.role = 'business_owner'
    and i.used_at is null and i.revoked_at is null and i.expires_at > now()
  for update;
  if not found then return; end if;

  select t.* into manufacturer from public.tenants t
  where t.id = invitation.tenant_id and t.type = 'manufacturer' and t.status = 'active'
  for update;
  if not found then return; end if;

  select t.* into business
  from public.memberships m join public.tenants t on t.id = m.tenant_id
  where m.user_id = p_user_id and m.role = 'business_owner'
    and t.type = 'business' and t.status = 'active'
  order by m.created_at asc limit 1 for update of t;

  if business.id is null then
    if exists (
      select 1 from public.memberships m join public.tenants t on t.id = m.tenant_id
      where m.user_id = p_user_id and m.role = 'business_staff'
        and t.type = 'business' and t.status = 'active'
    ) then return; end if;
    if p_business_name is null or length(trim(p_business_name)) < 2 or length(trim(p_business_name)) > 120 then return; end if;
    business_id := gen_random_uuid()::text;
    business_label := trim(p_business_name);
    business_slug := coalesce(nullif(trim(both '-' from regexp_replace(lower(business_label), '[^a-z0-9]+', '-', 'g')), ''), 'comercio')
      || '-' || substr(replace(business_id, '-', ''), 1, 8);
    insert into public.tenants(id,type,name,slug,contact_email,status,manufacturer_id)
      values(business_id,'business',business_label,business_slug,lower(user_email),'active',manufacturer.id);
    insert into public.memberships(user_id,tenant_id,role) values(p_user_id,business_id,'business_owner');
  else
    business_id := business.id;
    business_label := business.name;
    if business.manufacturer_id is not null and business.manufacturer_id <> manufacturer.id then return; end if;
    if exists (select 1 from public.cartels c where c.business_id = business_id
      and c.manufacturer_id is not null and c.manufacturer_id <> manufacturer.id) then return; end if;
    update public.tenants set manufacturer_id = manufacturer.id, updated_at = now()
    where id = business_id and (manufacturer_id is null or manufacturer_id = manufacturer.id);
    if not found then return; end if;
  end if;

  destination := nullif(trim(business.review_url), '');
  if destination is null then
    select c.target_url into destination from public.cartels c
    where c.business_id = business_id and c.status = 'active'
    order by c.created_at desc limit 1;
  end if;
  destination := coalesce(nullif(trim(destination), ''), 'https://www.google.com/maps');

  new_short_code := null;
  for attempt in 1..12 loop
    new_short_code := lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7));
    exit when not exists (select 1 from public.cartels c where c.short_code = new_short_code)
      and not exists (select 1 from public.business_staff s where s.short_code = new_short_code);
    new_short_code := null;
  end loop;
  if new_short_code is null then raise exception 'SHORT_CODE_GENERATION_FAILED'; end if;

  new_cartel_id := gen_random_uuid()::text;
  update public.tenant_invitations set used_at = now(), used_by_user_id = p_user_id
  where id = invitation.id and used_at is null and revoked_at is null and expires_at > now();
  if not found then return; end if;

  insert into public.cartels(id,tenant_id,business_id,manufacturer_id,short_code,name,location_description,target_url,status,nfc_enabled,qr_enabled,lineage_id)
  values(new_cartel_id,business_id,business_id,manufacturer.id,new_short_code,'Cartel nuevo','',destination,'active',true,true,new_cartel_id);

  return query select business_id,new_cartel_id,new_short_code,manufacturer.name,business_label;
end;
$$;
revoke all on function public.accept_manufacturer_business_invitation(text, uuid, text) from public, anon, authenticated;
grant execute on function public.accept_manufacturer_business_invitation(text, uuid, text) to service_role;
