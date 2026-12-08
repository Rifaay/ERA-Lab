-- A used invite link no longer links anyone by itself. The person who opens it becomes a *waiting* claim; the coach
-- sees who it is (their email) and approves or rejects. Only on approval does the link become the real one
-- (claimed_by), which is what every rule about plans, notes and sessions already checks. A link posted in a group chat
-- and grabbed by the wrong person therefore shows the coach a stranger, and opens nothing.
-- Links also last 24 hours now, not 7 days.

alter table public.invites add column pending_by uuid references auth.users (id) on delete cascade;
alter table public.invites alter column expires_at set default now() + interval '24 hours';

-- The archer's side: they use the code, and wait. One waiting claim per person, and a code already waiting for
-- someone else can't be taken over (the coach rejects it first, which frees the code for the right person).
create or replace function public.claim_invite(invite_code text) returns table (coach_id uuid, athlete_id text, name text)
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not signed in'; end if;
  if (select public.my_role()) is distinct from 'archer' then raise exception 'archers only'; end if;
  if exists (select 1 from public.invites i where i.claimed_by = me) then raise exception 'already linked'; end if;
  if (select count(*) from public.claim_attempts a where a.user_id = me and a.at > now() - interval '1 hour') >= 10 then
    raise exception 'too many tries';
  end if;
  perform 1 from public.invites i
    where i.code = upper(invite_code) and i.claimed_by is null and i.pending_by is null and i.expires_at > now() and i.coach_id <> me;
  if found then
    update public.invites i set pending_by = null where i.pending_by = me; -- an earlier waiting claim is replaced
    return query
      update public.invites i set pending_by = me
      where i.code = upper(invite_code) and i.claimed_by is null and i.pending_by is null and i.expires_at > now() and i.coach_id <> me
      returning i.coach_id, i.athlete_id, i.name;
  else
    delete from public.claim_attempts a where a.user_id = me and a.at < now() - interval '1 hour';
    insert into public.claim_attempts (user_id) values (me);
  end if;
end $$;

-- Where the caller stands: linked, waiting for the coach, or neither.
create function public.my_claim_status() returns table (state text, name text)
language sql stable security definer set search_path = '' as $$
  select case when i.claimed_by = (select auth.uid()) then 'linked' else 'waiting' end, i.name
  from public.invites i
  where i.claimed_by = (select auth.uid()) or i.pending_by = (select auth.uid())
  order by (i.claimed_by is not null) desc limit 1
$$;
revoke all on function public.my_claim_status() from public, anon;
grant execute on function public.my_claim_status() to authenticated;

-- The coach's side: who is waiting, with the email they signed up with so the coach can tell a stranger from their archer.
create function public.pending_claims() returns table (code text, athlete_id text, name text, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select public.my_role()) is distinct from 'coach' or (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'coaches only';
  end if;
  return query
    select i.code, i.athlete_id, i.name, u.email::text
    from public.invites i join auth.users u on u.id = i.pending_by
    where i.coach_id = (select auth.uid()) and i.claimed_by is null and i.pending_by is not null
    order by i.created_at;
end $$;
revoke all on function public.pending_claims() from public, anon;
grant execute on function public.pending_claims() to authenticated;

-- Approve (the link becomes real) or reject (the code is open again for the right person).
create function public.decide_claim(invite_code text, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); who uuid;
begin
  if (select public.my_role()) is distinct from 'coach' or (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'coaches only';
  end if;
  select i.pending_by into who from public.invites i
    where i.code = upper(invite_code) and i.coach_id = me and i.claimed_by is null and i.pending_by is not null for update;
  if who is null then raise exception 'nothing waiting'; end if;
  if approve then
    if exists (select 1 from public.invites i where i.claimed_by = who) then raise exception 'already linked'; end if;
    update public.invites i set claimed_by = who, pending_by = null where i.code = upper(invite_code);
  else
    update public.invites i set pending_by = null where i.code = upper(invite_code);
  end if;
end $$;
revoke all on function public.decide_claim(text, boolean) from public, anon;
grant execute on function public.decide_claim(text, boolean) to authenticated;
