-- Server-only operations for the routes that still answered 503 under Supabase:
-- business profile, manufacturer network overview and risk dismissals.
-- The Worker resolves the active tenant and role before calling any of these;
-- none of them is executable by anon or authenticated clients.

create table if not exists public.manufacturer_risk_dismissals (
  manufacturer_id text not null references public.tenants(id) on delete cascade,
  business_id text not null references public.tenants(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (manufacturer_id, business_id)
);
create index if not exists manufacturer_risk_dismissals_business_idx
  on public.manufacturer_risk_dismissals(business_id);
alter table public.manufacturer_risk_dismissals enable row level security;
revoke all on public.manufacturer_risk_dismissals from public, anon, authenticated;
grant all privileges on public.manufacturer_risk_dismissals to service_role;

-- Owner edits the business profile. When the review destination changes, every
-- active cartel follows it in the same transaction; short codes never change.
create or replace function public.update_business_profile(
  p_business_id text,
  p_name text,
  p_phone text,
  p_address text,
  p_category text,
  p_city text,
  p_website text,
  p_review_url text,
  p_sync_cartels boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant public.tenants%rowtype;
begin
  update public.tenants t
  set name = p_name,
      phone = nullif(p_phone, ''),
      address = nullif(p_address, ''),
      category = nullif(p_category, ''),
      city = nullif(p_city, ''),
      website = nullif(p_website, ''),
      review_url = nullif(p_review_url, ''),
      updated_at = now()
  where t.id = p_business_id and t.type = 'business' and t.status = 'active'
  returning t.* into v_tenant;

  if not found then
    raise exception 'BUSINESS_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_sync_cartels and coalesce(p_review_url, '') <> '' then
    update public.cartels c
    set target_url = p_review_url, updated_at = now()
    where c.business_id = p_business_id and c.status = 'active';
  end if;

  return to_jsonb(v_tenant);
end;
$$;

-- One row per business linked to the manufacturer (through its cartels or as
-- its origin manufacturer). last_scan_at only covers that manufacturer's cartels.
create or replace function public.manufacturer_business_overview(p_manufacturer_id text)
returns table(
  id text, name text, slug text, contact_email text, phone text, status text,
  plan text, created_at timestamptz, carteles_count bigint,
  last_scan_at timestamptz, dismissed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with linked as (
    select c.business_id as business_id from public.cartels c
    where c.manufacturer_id = p_manufacturer_id
    union
    select t.id from public.tenants t
    where t.manufacturer_id = p_manufacturer_id and t.type = 'business'
  )
  select t.id, t.name, t.slug, t.contact_email, t.phone, t.status, t.plan, t.created_at,
    (select count(*) from public.cartels c
      where c.business_id = t.id and c.manufacturer_id = p_manufacturer_id and c.status = 'active'),
    (select max(s.created_at) from public.scans s
      join public.cartels c on c.id = s.cartel_id
      where c.business_id = t.id and c.manufacturer_id = p_manufacturer_id and s.is_test = false),
    d.dismissed_at
  from linked l
  join public.tenants t on t.id = l.business_id and t.type = 'business'
  left join public.manufacturer_risk_dismissals d
    on d.manufacturer_id = p_manufacturer_id and d.business_id = t.id
  order by t.created_at desc;
$$;

revoke all on function public.update_business_profile(text,text,text,text,text,text,text,text,boolean) from public, anon, authenticated;
revoke all on function public.manufacturer_business_overview(text) from public, anon, authenticated;
grant execute on function public.update_business_profile(text,text,text,text,text,text,text,text,boolean) to service_role;
grant execute on function public.manufacturer_business_overview(text) to service_role;
