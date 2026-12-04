drop policy if exists profiles_select_self on public.profiles;
drop policy if exists profiles_select_platform_admin on public.profiles;
create policy profiles_select_self_or_platform_admin on public.profiles
for select to authenticated
using (id=(select auth.uid()) or private.is_platform_admin());
