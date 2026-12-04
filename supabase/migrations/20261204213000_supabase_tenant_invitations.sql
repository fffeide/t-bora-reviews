-- Atomically consume a one-time invitation and add the authenticated user to its tenant.
-- The Worker calls this with the service role only after validating the Supabase session.
create or replace function public.accept_tenant_invitation(
  p_token_hash text,
  p_user_id uuid
)
returns table(tenant_id text, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation public.tenant_invitations%rowtype;
  tenant_type text;
  verified_at timestamptz;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_user_id is null then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_token_hash, 0));

  select u.email_confirmed_at into verified_at
  from auth.users u
  join public.profiles p on p.id = u.id
  where u.id = p_user_id
    and u.email_confirmed_at is not null
    and p.email_verified_at is not null;
  if verified_at is null then
    return;
  end if;

  select i
    into invitation
  from public.tenant_invitations i
  join public.tenants t on t.id = i.tenant_id
  where i.token_hash = p_token_hash
    and i.used_at is null
    and i.revoked_at is null
    and i.expires_at > now()
    and t.status = 'active'
  for update of i;

  if not found then
    return;
  end if;

  select t.type into tenant_type from public.tenants t where t.id = invitation.tenant_id;

  -- Linked-business invitations need a separate atomic workflow that creates
  -- a new business tenant and its first poster. Never downgrade them to staff.
  if invitation.role = 'business_owner' then
    return;
  end if;

  if (invitation.role = 'business_staff' and tenant_type <> 'business')
    or (invitation.role in ('manufacturer_staff','manufacturer_viewer') and tenant_type <> 'manufacturer') then
    return;
  end if;

  update public.tenant_invitations
    set used_at = now(), used_by_user_id = p_user_id
  where id = invitation.id
    and used_at is null
    and revoked_at is null
    and expires_at > now();

  if not found then
    return;
  end if;

  insert into public.memberships(user_id, tenant_id, role)
    values (p_user_id, invitation.tenant_id, invitation.role)
    on conflict (user_id, tenant_id) do nothing;

  return query select invitation.tenant_id, invitation.role;
end;
$$;

revoke all on function public.accept_tenant_invitation(text, uuid) from public, anon, authenticated;
grant execute on function public.accept_tenant_invitation(text, uuid) to service_role;
