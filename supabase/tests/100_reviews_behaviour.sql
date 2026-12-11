-- Behavioural tests for the Tábora Reviews Supabase schema.
-- Run by scripts/supabase-sql-tests.sh on a throwaway database after all migrations.
-- Every check raises an exception on failure, so psql -v ON_ERROR_STOP=1 exits non-zero.
\set ON_ERROR_STOP 1
\set VERBOSITY terse

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.ok(condition boolean, label text) returns void language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'TEST FAILED: %', label; end if;
  raise notice 'ok - %', label;
end $$;

-- Runs a statement and asserts it fails with a message matching pattern.
create function tests.fails(statement text, pattern text, label text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlerrm ~* pattern then raise notice 'ok - %', label; return; end if;
    raise exception 'TEST FAILED: % (unexpected error: %)', label, sqlerrm;
  end;
  raise exception 'TEST FAILED: % (statement succeeded)', label;
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- Fixture users --------------------------------------------------------------
insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'owner-a@example.test',  now(), '{"full_name":"Owner A"}'),
  ('00000000-0000-0000-0000-00000000000b', 'owner-b@example.test',  now(), '{"full_name":"Owner B"}'),
  ('00000000-0000-0000-0000-00000000000c', 'maker@example.test',    now(), '{"full_name":"Maker"}'),
  ('00000000-0000-0000-0000-00000000000d', 'staff@example.test',    now(), '{"full_name":"Staff"}'),
  ('00000000-0000-0000-0000-00000000000e', 'newbiz@example.test',   now(), '{"full_name":"New Biz"}'),
  ('00000000-0000-0000-0000-00000000000f', 'maker2@example.test',   now(), '{"full_name":"Maker 2"}'),
  ('00000000-0000-0000-0000-000000000010', 'unverified@example.test', null, '{"full_name":"Unverified"}');

-- Everything below runs as the Worker does: service_role.
set role service_role;

-- 1. Bootstrap --------------------------------------------------------------
select public.bootstrap_initial_tenant('00000000-0000-0000-0000-00000000000a', 'owner-a@example.test', 'Owner A', 'Café A', 'business') as biz_a \gset
select public.bootstrap_initial_tenant('00000000-0000-0000-0000-00000000000b', 'owner-b@example.test', 'Owner B', 'Kiosco B', 'business') as biz_b \gset
select public.bootstrap_initial_tenant('00000000-0000-0000-0000-00000000000c', 'maker@example.test', 'Maker', 'Carteles SA', 'manufacturer') as mfr \gset
select public.bootstrap_initial_tenant('00000000-0000-0000-0000-00000000000f', 'maker2@example.test', 'Maker 2', 'Otra Imprenta', 'manufacturer') as mfr2 \gset

select tests.ok(
  public.bootstrap_initial_tenant('00000000-0000-0000-0000-00000000000a', 'owner-a@example.test', 'Owner A', 'Otro nombre', 'business') = :'biz_a',
  'bootstrap is idempotent for the same user');
select tests.ok((select role from public.memberships where user_id = '00000000-0000-0000-0000-00000000000a') = 'business_owner',
  'business registration grants business_owner');
select tests.ok((select role from public.memberships where user_id = '00000000-0000-0000-0000-00000000000c') = 'manufacturer_admin',
  'manufacturer registration grants manufacturer_admin');
select tests.fails($$select public.bootstrap_initial_tenant('00000000-0000-0000-0000-000000000010', 'unverified@example.test', 'X Y', 'Nope', 'business')$$,
  'AUTH_USER_NOT_VERIFIED', 'bootstrap rejects unverified accounts');
select tests.fails($$select public.bootstrap_initial_tenant('00000000-0000-0000-0000-00000000000e', 'newbiz@example.test', 'X Y', 'Nope', 'platform')$$,
  'INVALID_TENANT_TYPE', 'bootstrap never creates platform tenants');

-- 2. Cartel writes from the Worker -----------------------------------------
insert into public.cartels(id, tenant_id, business_id, short_code, name, target_url, lineage_id)
values ('cartel-a1', :'biz_a', :'biz_a', 'aaaa111', 'Mostrador', 'https://g.page/a/review', 'cartel-a1');
insert into public.cartels(id, tenant_id, business_id, short_code, name, target_url, lineage_id)
values ('cartel-b1', :'biz_b', :'biz_b', 'bbbb111', 'Caja', 'https://g.page/b/review', 'cartel-b1');

update public.cartels set target_url = 'https://g.page/a2/review', name = 'Mostrador principal' where id = 'cartel-a1';
select tests.ok((select target_url from public.cartels where id = 'cartel-a1') = 'https://g.page/a2/review',
  'worker can change the Google destination of a cartel');
update public.cartels set status = 'trash', deleted_at = now() where id = 'cartel-b1';
update public.cartels set status = 'active', deleted_at = null where id = 'cartel-b1';
select tests.ok((select status from public.cartels where id = 'cartel-b1') = 'active', 'worker can retire and restore a cartel');
select tests.fails($$update public.cartels set business_id = 'someone-else' where id = 'cartel-a1'$$,
  'immutable', 'cartel ownership stays immutable even for the worker');

-- 3. Replacement keeps the printed short code ------------------------------
select public.replace_cartel('cartel-a1', '00000000-0000-0000-0000-00000000000a', :'biz_a', 'business_owner',
  'Mostrador nuevo', 'Entrada', 'https://g.page/a2/review', 'broken') as replaced \gset
select tests.ok((:'replaced'::jsonb -> 'new' ->> 'short_code') = 'aaaa111', 'replacement inherits the printed short code');
select tests.ok((:'replaced'::jsonb -> 'new' ->> 'lineage_id') = 'cartel-a1', 'replacement keeps the lineage');
select tests.ok((select status from public.cartels where id = 'cartel-a1') = 'replaced', 'old cartel is archived as replaced');
select tests.ok((select short_code from public.cartels where id = 'cartel-a1') <> 'aaaa111', 'old cartel releases the short code');
select tests.ok((select replaced_by_cartel_id from public.cartels where id = 'cartel-a1') = (:'replaced'::jsonb -> 'new' ->> 'id'),
  'old cartel points to its replacement');
select tests.ok(public.replace_cartel('cartel-a1', '00000000-0000-0000-0000-00000000000a', :'biz_a', 'business_owner',
  'Otra vez', '', 'https://g.page/a2/review', 'broken') is null, 'an already replaced cartel cannot be replaced twice');
select tests.fails(format($$select public.replace_cartel('cartel-b1', '00000000-0000-0000-0000-00000000000a', %L, 'business_owner', 'X', '', 'https://g.page/x', 'lost')$$, :'biz_a'),
  'FORBIDDEN', 'a business cannot replace another business cartel');
select tests.fails(format($$select public.replace_cartel('cartel-b1', '00000000-0000-0000-0000-00000000000d', %L, 'business_owner', 'X', '', 'https://g.page/x', 'lost')$$, :'biz_b'),
  'FORBIDDEN', 'replacement requires a real membership with the claimed role');

-- 4. Team invitations -------------------------------------------------------
insert into public.tenant_invitations(id, tenant_id, created_by_user_id, role, token_hash, expires_at) values
  ('inv-staff',   :'biz_a', '00000000-0000-0000-0000-00000000000a', 'business_staff', repeat('1', 64), now() + interval '1 day'),
  ('inv-expired', :'biz_a', '00000000-0000-0000-0000-00000000000a', 'business_staff', repeat('2', 64), now() - interval '1 minute'),
  ('inv-revoked', :'biz_a', '00000000-0000-0000-0000-00000000000a', 'business_staff', repeat('3', 64), now() + interval '1 day');
update public.tenant_invitations set revoked_at = now() where id = 'inv-revoked';

select tests.ok((select count(*) from public.accept_tenant_invitation(repeat('1', 64), '00000000-0000-0000-0000-00000000000d')) = 1,
  'a valid staff invitation is accepted');
select tests.ok((select role from public.memberships where user_id = '00000000-0000-0000-0000-00000000000d' and tenant_id = :'biz_a') = 'business_staff',
  'accepted invitation creates the staff membership');
select tests.ok((select used_by_user_id from public.tenant_invitations where id = 'inv-staff') = '00000000-0000-0000-0000-00000000000d',
  'invitation records who used it');
select tests.ok((select count(*) from public.accept_tenant_invitation(repeat('1', 64), '00000000-0000-0000-0000-00000000000b')) = 0,
  'an invitation cannot be reused');
select tests.ok((select count(*) from public.accept_tenant_invitation(repeat('2', 64), '00000000-0000-0000-0000-00000000000b')) = 0,
  'an expired invitation is rejected');
select tests.ok((select count(*) from public.accept_tenant_invitation(repeat('3', 64), '00000000-0000-0000-0000-00000000000b')) = 0,
  'a revoked invitation is rejected');
select tests.ok((select count(*) from public.accept_tenant_invitation(repeat('1', 64), '00000000-0000-0000-0000-000000000010')) = 0,
  'an unverified account cannot accept invitations');

-- 5. Manufacturer -> business invitations ----------------------------------
insert into public.tenant_invitations(id, tenant_id, created_by_user_id, role, token_hash, expires_at) values
  ('inv-new-biz',   :'mfr',  '00000000-0000-0000-0000-00000000000c', 'business_owner', repeat('4', 64), now() + interval '30 days'),
  ('inv-existing',  :'mfr',  '00000000-0000-0000-0000-00000000000c', 'business_owner', repeat('5', 64), now() + interval '30 days'),
  ('inv-other-mfr', :'mfr2', '00000000-0000-0000-0000-00000000000f', 'business_owner', repeat('6', 64), now() + interval '30 days'),
  ('inv-staff-only',:'mfr',  '00000000-0000-0000-0000-00000000000c', 'business_owner', repeat('7', 64), now() + interval '30 days');

select tests.ok((select count(*) from public.accept_tenant_invitation(repeat('4', 64), '00000000-0000-0000-0000-00000000000e')) = 0,
  'a business_owner invitation is never accepted as a plain team invitation');

select * from public.accept_manufacturer_business_invitation(repeat('4', 64), '00000000-0000-0000-0000-00000000000e', 'Panadería Nueva') \gset new_
select tests.ok(:'new_tenant_id' is not null and :'new_short_code' ~ '^[a-z0-9]{7}$', 'new business is created with a first cartel');
select tests.ok((select manufacturer_id from public.tenants where id = :'new_tenant_id') = :'mfr', 'new business is linked to the manufacturer');
select tests.ok((select role from public.memberships where user_id = '00000000-0000-0000-0000-00000000000e' and tenant_id = :'new_tenant_id') = 'business_owner',
  'invited person becomes business_owner of the new business');
select tests.ok((select manufacturer_id from public.cartels where id = :'new_cartel_id') = :'mfr', 'first cartel belongs to the manufacturer network');

select tests.ok((select count(*) from public.accept_manufacturer_business_invitation(repeat('5', 64), '00000000-0000-0000-0000-00000000000b', null)) = 1,
  'an existing business owner can link their business');
select tests.ok((select manufacturer_id from public.tenants where id = :'biz_b') = :'mfr', 'existing business is linked to the manufacturer');
select tests.ok((select count(*) from public.accept_manufacturer_business_invitation(repeat('6', 64), '00000000-0000-0000-0000-00000000000b', null)) = 0,
  'a business linked to one manufacturer cannot be taken by another');
select tests.ok((select tenant_id from public.memberships where user_id = '00000000-0000-0000-0000-00000000000d' and role = 'business_staff') = :'biz_a',
  'fixture: staff user only has a staff membership');
select tests.ok((select count(*) from public.accept_manufacturer_business_invitation(repeat('7', 64), '00000000-0000-0000-0000-00000000000d', 'Algo')) = 0,
  'a staff member cannot accept an owner-level invitation');
select tests.ok((select count(*) from public.accept_manufacturer_business_invitation(repeat('4', 64), '00000000-0000-0000-0000-00000000000a', null)) = 0,
  'a manufacturer invitation cannot be reused');

-- 6. Scans, test scans and alerts ------------------------------------------
select (:'replaced'::jsonb -> 'new' ->> 'id') as cartel_a2 \gset
select public.record_cartel_scan('scan-1', :'cartel_a2', 'qr', null);
select public.record_cartel_scan('scan-2', :'cartel_a2', 'nfc', null);
insert into public.scans(id, cartel_id, channel, is_test) values ('scan-test', :'cartel_a2', 'qr', true);
select tests.ok((select count(*) from public.business_alerts where tenant_id = :'biz_a' and type = 'first_scan') = 1,
  'first real scan creates exactly one first_scan alert');
select tests.ok((select scans_count from public.business_cartel_scan_stats(:'biz_a') where lineage_id = 'cartel-a1') = 2,
  'stats count real scans only, grouped by lineage');
select tests.ok((public.cartel_scan_detail(:'biz_a', 'cartel-a1') ->> 'totalScans')::int = 2, 'cartel detail excludes test scans');
select tests.fails(format($$select public.record_cartel_scan('scan-x', %L, 'qr', null)$$, 'cartel-a1'),
  'CARTEL_NOT_ACTIVE', 'replaced cartels do not record scans');
insert into public.business_staff(id, tenant_id, name, short_code) values ('staff-b', :'biz_b', 'Ana', 'stfb111');
select tests.fails(format($$select public.record_cartel_scan('scan-y', %L, 'qr', 'staff-b')$$, :'cartel_a2'),
  'STAFF_NOT_ACTIVE', 'staff attribution must belong to the same business');

-- 7. Direct client access (PostgREST as authenticated) ----------------------
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select tests.ok((select count(*) from public.cartels where business_id = :'biz_a') = 0, 'business B cannot read business A cartels');
select tests.ok((select count(*) from public.scans) = 0, 'business B cannot read business A scans');
select tests.ok((select count(*) from public.tenants where id = :'biz_a') = 0, 'business B cannot read business A tenant');
select tests.fails($$insert into public.cartels(id, tenant_id, business_id, short_code, name, target_url) select 'x', id, id, 'xxxx999', 'x', 'https://g.page/x' from public.tenants limit 1$$,
  'permission denied', 'clients cannot insert cartels directly');
select tests.fails($$update public.memberships set role = 'platform_admin'$$, 'permission denied', 'clients cannot change their role');
select tests.fails($$select public.replace_cartel('a', null, 'b', 'business_owner', 'x', '', 'https://g.page/x', 'lost')$$,
  'permission denied', 'clients cannot call server-only RPCs');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select tests.ok((select count(*) from public.cartels where manufacturer_id = :'mfr') >= 1, 'manufacturer can read cartels of its network');
select tests.ok((select count(*) from public.scans) = 0, 'manufacturer cannot read business scans');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
select tests.ok((select count(*) from public.scans) = 3, 'staff can read the scans of their own business');
select tests.ok((select count(*) from public.cartels where business_id = :'biz_b') = 0, 'staff cannot read other businesses');

reset role;
\echo 'All Supabase behaviour tests passed.'
