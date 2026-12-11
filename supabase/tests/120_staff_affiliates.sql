-- D3: staff members are affiliates with their own QR. Reuses fixtures from 100/110.
\set ON_ERROR_STOP 1
\set VERBOSITY terse

set role service_role;
select tenant_id as biz_a from public.memberships where user_id = '00000000-0000-0000-0000-00000000000a' \gset
select tenant_id as biz_b from public.memberships where user_id = '00000000-0000-0000-0000-00000000000b' \gset

select tests.ok(not exists (select 1 from public.scans where business_id is null), 'every existing scan has a business');
select tests.ok((select count(*) from public.scans s join public.cartels c on c.id = s.cartel_id where s.business_id <> c.business_id) = 0,
  'cartel scans belong to the business of their cartel');

insert into public.business_staff(id, tenant_id, name, short_code) values ('aff-1', :'biz_a', 'Lucía', 'affluc1');
select tests.ok((select role from public.business_staff where id = 'aff-1') = 'Atención', 'a staff member only needs a name');

-- biz_a has a review_url from 110 (profile tests): it is the affiliate destination.
select public.record_staff_scan('aff-scan-1', 'affluc1', 'qr') as res \gset
select tests.ok((:'res'::jsonb ->> 'target_url') = (select review_url from public.tenants where id = :'biz_a'),
  'affiliate QR goes to the business review URL');
select tests.ok((select cartel_id is null and staff_id = 'aff-1' and business_id = :'biz_a' from public.scans where id = 'aff-scan-1'),
  'affiliate scans are attributed to the staff member, not to a cartel');

update public.tenants set review_url = null where id = :'biz_a';
select public.record_staff_scan('aff-scan-2', 'affluc1', 'nfc') as res2 \gset
select tests.ok((:'res2'::jsonb ->> 'target_url') = (select target_url from public.cartels where business_id = :'biz_a' and status = 'active' order by created_at desc limit 1),
  'without a review URL the newest active cartel destination is used');

select tests.ok(public.record_staff_scan('aff-scan-3', 'nosuchc', 'qr') is null, 'unknown codes return null');
select tests.ok(public.record_staff_scan('aff-scan-4', (select short_code from public.cartels where status = 'active' limit 1), 'qr') is null,
  'cartel codes are not treated as staff codes');
update public.business_staff set active = false where id = 'aff-1';
select tests.ok(public.record_staff_scan('aff-scan-5', 'affluc1', 'qr') is null, 'inactive staff codes no longer record scans');
update public.business_staff set active = true where id = 'aff-1';

insert into public.business_staff(id, tenant_id, name, short_code) values ('aff-b', :'biz_b', 'Bruno', 'affbru1');
select tests.fails($$insert into public.scans(id, business_id, staff_id) values ('bad-1', (select tenant_id from public.memberships where user_id = '00000000-0000-0000-0000-00000000000a'), 'aff-b')$$,
  'SCAN_STAFF_MISMATCH', 'a scan cannot credit staff from another business');
select tests.fails(format($$insert into public.scans(id, business_id) values ('bad-2', %L)$$, :'biz_a'),
  'SCAN_SOURCE_REQUIRED', 'a scan needs a cartel or a staff member');
select tests.fails(format($$insert into public.scans(id, business_id, cartel_id) values ('bad-3', %L, (select id from public.cartels where business_id = %L limit 1))$$, :'biz_b', :'biz_a'),
  'SCAN_BUSINESS_MISMATCH', 'a cartel scan cannot be credited to another business');

select tests.ok((select scans_count from public.business_cartel_scan_stats(:'biz_a') where lineage_id = 'cartel-a1') = 2,
  'affiliate scans do not inflate cartel statistics');

-- Removing a staff row keeps its historical scans for the business.
delete from public.business_staff where id = 'aff-1';
select tests.ok((select count(*) from public.scans where id in ('aff-scan-1','aff-scan-2') and staff_id is null) = 2,
  'deleting a staff member keeps their scans for the business');

reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
select tests.ok((select count(*) from public.scans where id in ('aff-scan-1','aff-scan-2')) =
  (select count(*) from public.scans where id in ('aff-scan-1','aff-scan-2') and business_id in
    (select tenant_id from public.memberships where user_id = '00000000-0000-0000-0000-00000000000d')),
  'staff only see affiliate scans of their own business');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select tests.ok((select count(*) from public.scans where id in ('aff-scan-1','aff-scan-2')) = 2, 'owner sees affiliate scans');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select tests.ok((select count(*) from public.scans where id in ('aff-scan-1','aff-scan-2')) = 0, 'other businesses cannot see them');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select tests.ok((select count(*) from public.scans) = 0, 'manufacturers still cannot read scans');
select tests.fails($$select public.record_staff_scan('x', 'y', 'qr')$$, 'permission denied', 'clients cannot record staff scans');
reset role;
\echo 'Staff affiliate tests passed.'
