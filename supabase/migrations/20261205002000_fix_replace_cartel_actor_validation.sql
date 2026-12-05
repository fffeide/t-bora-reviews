create or replace function public.replace_cartel(
  p_cartel_id text,
  p_actor_user_id uuid,
  p_actor_tenant_id text,
  p_actor_role text,
  p_name text,
  p_location_description text,
  p_target_url text,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_cartel public.cartels%rowtype;
  new_cartel public.cartels%rowtype;
  new_id text := gen_random_uuid()::text;
  archived_code text;
  actor_membership_exists boolean;
begin
  if p_actor_role not in ('business_owner','manufacturer_admin','manufacturer_staff') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select exists(
    select 1 from public.memberships
    where user_id = p_actor_user_id
      and tenant_id = p_actor_tenant_id
      and role = p_actor_role
  ) into actor_membership_exists;

  if not actor_membership_exists then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into old_cartel
  from public.cartels
  where id = p_cartel_id and status = 'active'
  for update;

  if not found then
    return null;
  end if;

  if p_actor_role = 'business_owner' then
    if old_cartel.business_id <> p_actor_tenant_id or old_cartel.manufacturer_id is not null then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  else
    if old_cartel.manufacturer_id is distinct from p_actor_tenant_id then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;

  if p_name is null or length(trim(p_name)) < 1 or length(p_name) > 100
    or length(coalesce(p_location_description,'')) > 160
    or p_reason not in ('broken','lost','chip_failure','design_update') then
    raise exception 'INVALID_REPLACEMENT' using errcode = '22023';
  end if;

  archived_code := 'old-' || left(old_cartel.id, 12);

  update public.cartels
  set short_code = archived_code,
      status = 'replaced',
      replacement_reason = p_reason,
      lineage_id = coalesce(lineage_id, id),
      updated_at = now()
  where id = old_cartel.id;

  insert into public.cartels (
    id, tenant_id, business_id, manufacturer_id, short_code, name,
    location_description, target_url, status, nfc_enabled, qr_enabled,
    lineage_id, replaced_cartel_id, created_at, updated_at
  ) values (
    new_id, old_cartel.tenant_id, old_cartel.business_id, old_cartel.manufacturer_id,
    old_cartel.short_code, trim(p_name), nullif(trim(coalesce(p_location_description,'')), ''),
    p_target_url, 'active', old_cartel.nfc_enabled, old_cartel.qr_enabled,
    coalesce(old_cartel.lineage_id, old_cartel.id), old_cartel.id, now(), now()
  ) returning * into new_cartel;

  update public.cartels set replaced_by_cartel_id = new_id where id = old_cartel.id
  returning * into old_cartel;

  return jsonb_build_object('old', to_jsonb(old_cartel), 'new', to_jsonb(new_cartel));
end;
$$;

revoke all on function public.replace_cartel(text,uuid,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.replace_cartel(text,uuid,text,text,text,text,text,text) to service_role;
