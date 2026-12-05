-- Atomic replacement and scan persistence for the Supabase-backed redirect service.
-- All functions are server-only: the Worker checks the active tenant/role before calling them.

create or replace function public.replace_cartel(
  p_old_id text,
  p_tenant_id text,
  p_scope text,
  p_new_id text,
  p_name text,
  p_location_description text,
  p_target_url text,
  p_reason text,
  p_archived_short_code text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.cartels%rowtype;
  v_new public.cartels%rowtype;
begin
  if p_scope not in ('business','manufacturer') then
    raise exception 'INVALID_SCOPE' using errcode = '22023';
  end if;

  select * into v_old
  from public.cartels
  where id = p_old_id
    and status = 'active'
    and (
      (p_scope = 'business' and business_id = p_tenant_id)
      or (p_scope = 'manufacturer' and manufacturer_id = p_tenant_id)
    )
  for update;

  if not found then
    raise exception 'CARTEL_NOT_FOUND_OR_REPLACED' using errcode = 'P0002';
  end if;

  update public.cartels
  set short_code = p_archived_short_code, updated_at = now()
  where id = v_old.id;

  insert into public.cartels (
    id, tenant_id, business_id, manufacturer_id, short_code, name,
    location_description, target_url, status, nfc_enabled, qr_enabled,
    lineage_id, replaced_cartel_id, created_at, updated_at
  ) values (
    p_new_id, v_old.tenant_id, v_old.business_id, v_old.manufacturer_id,
    v_old.short_code, p_name, p_location_description, p_target_url,
    'active', v_old.nfc_enabled, v_old.qr_enabled,
    coalesce(v_old.lineage_id, v_old.id), v_old.id, now(), now()
  ) returning * into v_new;

  update public.cartels
  set status = 'replaced',
      replaced_by_cartel_id = v_new.id,
      replacement_reason = p_reason,
      lineage_id = coalesce(lineage_id, id),
      updated_at = now()
  where id = v_old.id
  returning * into v_old;

  return jsonb_build_object('old', to_jsonb(v_old), 'new', to_jsonb(v_new));
end;
$$;

create or replace function public.record_cartel_scan(
  p_scan_id text,
  p_cartel_id text,
  p_channel text,
  p_staff_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cartel public.cartels%rowtype;
  v_scan public.scans%rowtype;
  v_lineage text;
  v_count bigint;
begin
  if p_channel not in ('qr','nfc','unknown') then
    raise exception 'INVALID_SCAN_CHANNEL' using errcode = '22023';
  end if;

  select * into v_cartel
  from public.cartels
  where id = p_cartel_id and status = 'active'
  for share;
  if not found then
    raise exception 'CARTEL_NOT_ACTIVE' using errcode = 'P0002';
  end if;

  if p_staff_id is not null and not exists (
    select 1 from public.business_staff s
    where s.id = p_staff_id and s.tenant_id = v_cartel.business_id and s.active = true
  ) then
    raise exception 'STAFF_NOT_ACTIVE' using errcode = 'P0002';
  end if;

  insert into public.scans(id, cartel_id, channel, staff_id, is_test, created_at)
  values (p_scan_id, v_cartel.id, p_channel, p_staff_id, false, now())
  returning * into v_scan;

  v_lineage := coalesce(v_cartel.lineage_id, v_cartel.id);
  select count(*) into v_count
  from public.scans s
  join public.cartels c on c.id = s.cartel_id
  where c.business_id = v_cartel.business_id
    and coalesce(c.lineage_id, c.id) = v_lineage
    and s.is_test = false;

  if v_count = 1 then
    insert into public.business_alerts(
      id, tenant_id, type, title, message, severity, dedupe_key, created_at
    ) values (
      gen_random_uuid()::text,
      v_cartel.business_id,
      'first_scan',
      'Primera interacción recibida',
      'El cartel "' || v_cartel.name || '" recibió su primera interacción real.',
      'info',
      'first-scan:' || v_lineage,
      now()
    ) on conflict (dedupe_key) do nothing;
  end if;

  return to_jsonb(v_scan);
end;
$$;

create or replace function public.business_cartel_scan_stats(p_business_id text)
returns table(lineage_id text, scans_count bigint, last_scanned_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(c.lineage_id, c.id),
         count(s.id),
         max(s.created_at)
  from public.cartels c
  left join public.scans s on s.cartel_id = c.id and s.is_test = false
  where c.business_id = p_business_id
  group by coalesce(c.lineage_id, c.id);
$$;

create or replace function public.cartel_scan_detail(p_business_id text, p_lineage_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with related as (
    select id, created_at
    from public.cartels
    where business_id = p_business_id
      and coalesce(lineage_id, id) = p_lineage_id
  ),
  real_scans as (
    select s.id, s.channel, s.created_at
    from public.scans s
    join related r on r.id = s.cartel_id
    where s.is_test = false
  ),
  month_scans as (
    select * from real_scans
    where created_at >= date_trunc('month', now())
  ),
  recent as (
    select id, channel, created_at
    from real_scans
    order by created_at desc
    limit 12
  )
  select jsonb_build_object(
    'totalScans', (select count(*) from real_scans),
    'monthScans', (select count(*) from month_scans),
    'nfcScans', (select count(*) from month_scans where channel = 'nfc'),
    'qrScans', (select count(*) from month_scans where channel = 'qr'),
    'peakHour', (
      select lpad(extract(hour from created_at)::int::text, 2, '0') || ':00 h'
      from real_scans group by extract(hour from created_at)
      order by count(*) desc limit 1
    ),
    'peakDay', (
      select case extract(dow from created_at)::int
        when 0 then 'Domingos' when 1 then 'Lunes' when 2 then 'Martes'
        when 3 then 'Miércoles' when 4 then 'Jueves' when 5 then 'Viernes'
        else 'Sábados' end
      from real_scans group by extract(dow from created_at)
      order by count(*) desc limit 1
    ),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'channel', channel, 'created_at', created_at)
                       order by created_at desc)
      from recent
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.replace_cartel(text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.record_cartel_scan(text,text,text,text) from public, anon, authenticated;
revoke all on function public.business_cartel_scan_stats(text) from public, anon, authenticated;
revoke all on function public.cartel_scan_detail(text,text) from public, anon, authenticated;
grant execute on function public.replace_cartel(text,text,text,text,text,text,text,text,text) to service_role;
grant execute on function public.record_cartel_scan(text,text,text,text) to service_role;
grant execute on function public.business_cartel_scan_stats(text) to service_role;
grant execute on function public.cartel_scan_detail(text,text) to service_role;
