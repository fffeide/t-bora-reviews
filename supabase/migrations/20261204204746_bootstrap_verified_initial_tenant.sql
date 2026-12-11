create or replace function public.bootstrap_initial_tenant(
  p_user_id uuid,
  p_email text,
  p_display_name text,
  p_tenant_name text,
  p_tenant_type text,
  p_phone text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_email text;
  v_email_confirmed_at timestamptz;
  v_existing_tenant_id text;
  v_tenant_id text;
  v_slug_base text;
  v_role text;
begin
  if p_tenant_type not in ('business', 'manufacturer') then
    raise exception 'INVALID_TENANT_TYPE';
  end if;

  if length(trim(coalesce(p_display_name, ''))) < 2
    or length(trim(p_display_name)) > 100
    or length(trim(coalesce(p_tenant_name, ''))) < 2
    or length(trim(p_tenant_name)) > 120
    or length(trim(coalesce(p_email, ''))) > 254
    or (p_phone is not null and length(trim(p_phone)) > 32) then
    raise exception 'INVALID_REGISTRATION_DETAILS';
  end if;

  select u.email, u.email_confirmed_at
    into v_user_email, v_email_confirmed_at
  from auth.users u
  where u.id = p_user_id;

  if not found
    or v_email_confirmed_at is null
    or lower(v_user_email) is distinct from lower(trim(p_email)) then
    raise exception 'AUTH_USER_NOT_VERIFIED';
  end if;

  -- Serialize first-tenant creation for this account so concurrent OTP retries
  -- cannot create duplicate initial workspaces.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  select m.tenant_id
    into v_existing_tenant_id
  from public.memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = p_user_id
    and t.status = 'active'
  order by m.created_at asc, m.tenant_id asc
  limit 1;

  if v_existing_tenant_id is not null then
    return v_existing_tenant_id;
  end if;

  insert into public.profiles (id, email, display_name, email_verified_at)
  values (
    p_user_id,
    lower(trim(p_email)),
    trim(p_display_name),
    v_email_confirmed_at
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = excluded.display_name,
        email_verified_at = coalesce(public.profiles.email_verified_at, excluded.email_verified_at),
        updated_at = now();

  v_tenant_id := gen_random_uuid()::text;
  v_slug_base := btrim(
    left(regexp_replace(lower(trim(p_tenant_name)), '[^a-z0-9]+', '-', 'g'), 48),
    '-'
  );
  if v_slug_base = '' then
    v_slug_base := 'cuenta';
  end if;

  v_role := case
    when p_tenant_type = 'manufacturer' then 'manufacturer_admin'
    else 'business_owner'
  end;

  insert into public.tenants (
    id, type, name, slug, contact_email, phone, status
  ) values (
    v_tenant_id,
    p_tenant_type,
    trim(p_tenant_name),
    v_slug_base || '-' || left(v_tenant_id, 8),
    lower(trim(p_email)),
    nullif(trim(coalesce(p_phone, '')), ''),
    'active'
  );

  insert into public.memberships (user_id, tenant_id, role)
  values (p_user_id, v_tenant_id, v_role);

  return v_tenant_id;
end;
$function$;

revoke all on function public.bootstrap_initial_tenant(uuid, text, text, text, text, text) from public;
revoke all on function public.bootstrap_initial_tenant(uuid, text, text, text, text, text) from anon, authenticated;
grant execute on function public.bootstrap_initial_tenant(uuid, text, text, text, text, text) to service_role;
