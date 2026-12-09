-- 0017 asked for both sign-in steps from everyone, but archers sign in with one. The coach still needs both; the archer
-- joins their own channel with the one step they have.
create or replace function public.chat_allowed(channel text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare a uuid;
begin
  if channel !~ '^chat:[0-9a-f-]{36}$' then return false; end if;
  a := substr(channel, 6)::uuid;
  if a = (select auth.uid()) then return (select public.my_role()) = 'archer'; end if; -- the archer
  return (select auth.jwt() ->> 'aal') = 'aal2' -- their linked coach, with both steps
    and exists (select 1 from public.invites i where i.coach_id = (select auth.uid()) and i.claimed_by = a);
end $$;
