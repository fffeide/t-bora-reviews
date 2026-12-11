-- D3: each business_staff member is an affiliate with their own QR. Scans of a
-- staff QR belong to the staff member and the business, not to any cartel.
--   * scans.business_id is the owning business for every scan (backfilled from cartels).
--   * scans.cartel_id becomes optional: affiliate scans have no cartel.
--   * A trigger keeps business_id, cartel_id and staff_id consistent.
--   * record_staff_scan resolves a staff short code, records the scan and returns
--     the destination (business review URL, else its newest active cartel) in one call.

alter table public.scans add column if not exists business_id text references public.tenants(id) on delete cascade;
update public.scans s set business_id = c.business_id
from public.cartels c where c.id = s.cartel_id and s.business_id is null;
alter table public.scans alter column business_id set not null;
alter table public.scans alter column cartel_id drop not null;
create index if not exists scans_business_test_created_idx on public.scans(business_id, is_test, created_at);

create or replace function private.scans_enforce_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cartel_business text;
begin
  if new.cartel_id is not null then
    select c.business_id into v_cartel_business from public.cartels c where c.id = new.cartel_id;
    if new.business_id is null then
      new.business_id := v_cartel_business;
    elsif new.business_id is distinct from v_cartel_business then
      raise exception 'SCAN_BUSINESS_MISMATCH' using errcode = '23514';
    end if;
  end if;
  if new.business_id is null then
    raise exception 'SCAN_BUSINESS_REQUIRED' using errcode = '23502';
  end if;
  -- Only on insert: deleting a staff row later sets staff_id to null on old scans.
  if tg_op = 'INSERT' and new.cartel_id is null and new.staff_id is null then
    raise exception 'SCAN_SOURCE_REQUIRED' using errcode = '23514';
  end if;
  if new.staff_id is not null and not exists (
    select 1 from public.business_staff s where s.id = new.staff_id and s.tenant_id = new.business_id
  ) then
    raise exception 'SCAN_STAFF_MISMATCH' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.scans_enforce_owner() from public, anon, authenticated;

drop trigger if exists scans_enforce_owner on public.scans;
create trigger scans_enforce_owner before insert or update of business_id, cartel_id, staff_id on public.scans
for each row execute function private.scans_enforce_owner();

-- Staff (owner and collaborators) read every scan of their business, affiliate scans included.
drop policy if exists scans_select_business_only on public.scans;
create policy scans_select_business_only on public.scans for select to authenticated
using (private.has_tenant_role(business_id, array['business_owner','business_staff']));

-- Returns null when the code is not an active staff member, so the redirect can
-- fall through to cartel codes without an error round trip.
create or replace function public.record_staff_scan(
  p_scan_id text,
  p_short_code text,
  p_channel text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff public.business_staff%rowtype;
  v_target text;
begin
  if p_channel not in ('qr','nfc','unknown') then
    raise exception 'INVALID_SCAN_CHANNEL' using errcode = '22023';
  end if;

  select s.* into v_staff
  from public.business_staff s
  join public.tenants t on t.id = s.tenant_id and t.type = 'business' and t.status = 'active'
  where s.short_code = p_short_code and s.active = true
  for share of s;
  if not found then
    return null;
  end if;

  select coalesce(
    nullif((select t.review_url from public.tenants t where t.id = v_staff.tenant_id), ''),
    (select c.target_url from public.cartels c
      where c.business_id = v_staff.tenant_id and c.status = 'active'
      order by c.created_at desc limit 1)
  ) into v_target;
  if v_target is null then
    raise exception 'STAFF_DESTINATION_NOT_CONFIGURED' using errcode = 'P0002';
  end if;

  insert into public.scans(id, business_id, cartel_id, channel, staff_id, is_test, created_at)
  values (p_scan_id, v_staff.tenant_id, null, p_channel, v_staff.id, false, now());

  return jsonb_build_object('target_url', v_target, 'staff_id', v_staff.id, 'business_id', v_staff.tenant_id);
end;
$$;

revoke all on function public.record_staff_scan(text,text,text) from public, anon, authenticated;
grant execute on function public.record_staff_scan(text,text,text) to service_role;
