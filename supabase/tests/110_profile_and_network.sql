-- Profile, brand and manufacturer network operations. Runs after 100_reviews_behaviour.sql
-- and reuses its fixtures (tests schema, businesses A/B, manufacturers, Panadería Nueva).
\set ON_ERROR_STOP 1
\set VERBOSITY terse

set role service_role;
select tenant_id as biz_a from public.memberships where user_id = '00000000-0000-0000-0000-00000000000a' \gset
select tenant_id as biz_b from public.memberships where user_id = '00000000-0000-0000-0000-00000000000b' \gset
select tenant_id as mfr from public.memberships where user_id = '00000000-0000-0000-0000-00000000000c' \gset
select tenant_id as mfr2 from public.memberships where user_id = '00000000-0000-0000-0000-00000000000f' \gset
select tenant_id as newbiz from public.memberships where user_id = '00000000-0000-0000-0000-00000000000e' \gset

-- 1. Business profile -------------------------------------------------------
select public.update_business_profile(:'biz_a', 'Café A Renovado', '1144556677', 'Calle 1', 'Cafetería', 'CABA', '',
  'https://g.page/cafe-a-nuevo', true) as profile \gset
select tests.ok((:'profile'::jsonb ->> 'name') = 'Café A Renovado', 'profile update returns the new name');
select tests.ok((:'profile'::jsonb ->> 'website') is null, 'empty optional fields are stored as null');
select tests.ok(not exists (select 1 from public.cartels where business_id = :'biz_a' and status = 'active'
  and target_url <> 'https://g.page/cafe-a-nuevo'), 'new review URL is applied to every active cartel');
select tests.ok(exists (select 1 from public.cartels where business_id = :'biz_a' and status = 'replaced'
  and target_url <> 'https://g.page/cafe-a-nuevo'), 'replaced cartels keep their historical destination');
select tests.ok((select count(*) from public.cartels where business_id = :'biz_b' and target_url = 'https://g.page/cafe-a-nuevo') = 0,
  'profile update never touches another business');

select public.update_business_profile(:'biz_a', 'Café A Renovado', '', '', '', '', '', 'https://g.page/otro', false) as profile2 \gset
select tests.ok(not exists (select 1 from public.cartels where business_id = :'biz_a' and target_url = 'https://g.page/otro'),
  'without sync the cartels keep their destination');
select tests.fails(format($$select public.update_business_profile(%L, 'X', '', '', '', '', '', '', false)$$, :'mfr'),
  'BUSINESS_NOT_FOUND', 'profile update rejects non-business tenants');

-- 2. Manufacturer overview --------------------------------------------------
select tests.ok((select count(*) from public.manufacturer_business_overview(:'mfr') where id in (:'newbiz', :'biz_b')) = 2,
  'overview lists businesses linked to the manufacturer');
select tests.ok((select count(*) from public.manufacturer_business_overview(:'mfr') where id = :'biz_a') = 0,
  'overview excludes businesses outside the network');
select tests.ok((select count(*) from public.manufacturer_business_overview(:'mfr2')) = 0,
  'another manufacturer sees none of them');
select tests.ok((select carteles_count from public.manufacturer_business_overview(:'mfr') where id = :'newbiz') = 1,
  'overview counts the active cartels from this manufacturer');

select id as newbiz_cartel from public.cartels where business_id = :'newbiz' and status = 'active' limit 1 \gset
select tests.ok((select last_scan_at from public.manufacturer_business_overview(:'mfr') where id = :'newbiz') is null,
  'no scans means no last_scan_at');
select public.record_cartel_scan('scan-net-1', :'newbiz_cartel', 'qr', null);
select tests.ok((select last_scan_at from public.manufacturer_business_overview(:'mfr') where id = :'newbiz') is not null,
  'a real scan sets last_scan_at');

insert into public.manufacturer_risk_dismissals(manufacturer_id, business_id) values (:'mfr', :'newbiz');
select tests.ok((select dismissed_at from public.manufacturer_business_overview(:'mfr') where id = :'newbiz') is not null,
  'risk dismissals are exposed to the overview of the same manufacturer');
select tests.ok((select dismissed_at from public.manufacturer_business_overview(:'mfr') where id = :'biz_b') is null,
  'a dismissal only applies to its own business');

-- 3. Client access ---------------------------------------------------------
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select tests.fails($$select * from public.manufacturer_business_overview('x')$$, 'permission denied',
  'clients cannot call the overview RPC');
select tests.fails($$select public.update_business_profile('x','x','','','','','','',false)$$, 'permission denied',
  'clients cannot call the profile RPC');
select tests.fails($$select * from public.manufacturer_risk_dismissals$$, 'permission denied',
  'clients cannot read risk dismissals');
reset role;
\echo 'Profile and network tests passed.'
