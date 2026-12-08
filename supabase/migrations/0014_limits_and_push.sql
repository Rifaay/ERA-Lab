-- Notifications and the remaining open tables.
-- 1. A coach subscribes a phone to notifications only after both sign-in steps: a stolen password alone could otherwise
--    receive archers' names. Archers sign in with one step. Reading and removing one's own phones needs no more.
drop policy if exists "own phones" on public.push_subs;
drop policy if exists "own phones, read" on public.push_subs;
drop policy if exists "own phones, remove" on public.push_subs;
drop policy if exists "own phones, add" on public.push_subs;
drop policy if exists "own phones, change" on public.push_subs;
create policy "own phones, read" on public.push_subs for select to authenticated using (user_id = (select auth.uid()));
create policy "own phones, remove" on public.push_subs for delete to authenticated using (user_id = (select auth.uid()));
create policy "own phones, add" on public.push_subs for insert to authenticated
  with check (user_id = (select auth.uid()) and ((select public.my_role()) = 'archer' or (select auth.jwt() ->> 'aal') = 'aal2'));
create policy "own phones, change" on public.push_subs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and ((select public.my_role()) = 'archer' or (select auth.jwt() ->> 'aal') = 'aal2'));

-- 2. Only the browsers' own push services: the server calls whatever address is stored here.
--    Chrome, Samsung, Opera: Google. Firefox: Mozilla. Safari: Apple. Edge on Windows: Microsoft.
delete from public.push_subs where endpoint !~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/';
alter table public.push_subs drop constraint if exists push_subs_known_service;
alter table public.push_subs add constraint push_subs_known_service
  check (endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/');

-- 3. Ten phones per account: an eleventh replaces the one unused longest, so a new phone is never refused.
create or replace function public.cap_push_subs() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subs s using (
    select user_id, endpoint, row_number() over (partition by user_id order by updated_at desc, endpoint) as n
    from public.push_subs where user_id in (select user_id from new_rows)
  ) ranked
  where ranked.n > 10 and s.user_id = ranked.user_id and s.endpoint = ranked.endpoint;
  return null;
end $$;
revoke all on function public.cap_push_subs() from public, anon, authenticated;
drop trigger if exists push_subs_cap on public.push_subs;
create trigger push_subs_cap after insert on public.push_subs referencing new table as new_rows
  for each statement execute function public.cap_push_subs();

-- 4. Ceilings on the other tables a signed-up visitor can write, far above real use (a session is a few KB, an archer
--    shoots perhaps 200 a year). Counted per statement, so saving a row that already exists passes at the ceiling.
-- shortcut: per account; many scripted accounts need sign-up closed or a CAPTCHA.
create or replace function public.cap_archer_sessions() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.archer_sessions s where s.archer_id in (select n.archer_id from new_rows n)
             group by s.archer_id having count(*) > 2000 or sum(pg_column_size(s.data)) > 50 * 1024 * 1024) then
    raise exception 'session limit reached' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' and exists (select 1 from public.archer_sessions s where s.coach_id in (select n.coach_id from new_rows n)
             group by s.coach_id having count(*) > 20000) then
    raise exception 'session limit reached' using errcode = 'check_violation';
  end if;
  return null;
end $$;
revoke all on function public.cap_archer_sessions() from public, anon, authenticated;
create index if not exists archer_sessions_coach on public.archer_sessions (coach_id, updated_at desc);
drop trigger if exists archer_sessions_cap_insert on public.archer_sessions;
create trigger archer_sessions_cap_insert after insert on public.archer_sessions referencing new table as new_rows
  for each statement execute function public.cap_archer_sessions();
drop trigger if exists archer_sessions_cap_update on public.archer_sessions;
create trigger archer_sessions_cap_update after update on public.archer_sessions referencing new table as new_rows
  for each statement execute function public.cap_archer_sessions();

create or replace function public.cap_invites() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.invites i where i.coach_id in (select n.coach_id from new_rows n) group by i.coach_id having count(*) > 500) then
    raise exception 'invite limit reached' using errcode = 'check_violation';
  end if;
  return null;
end $$;
revoke all on function public.cap_invites() from public, anon, authenticated;
drop trigger if exists invites_cap on public.invites;
create trigger invites_cap after insert on public.invites referencing new table as new_rows
  for each statement execute function public.cap_invites();
