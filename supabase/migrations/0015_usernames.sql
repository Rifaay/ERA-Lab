-- Usernames, and finding each other by them. Everyone picks a unique username (3 to 20 lowercase letters, digits or
-- underscores, starting with a letter). A coach finds archers and an archer finds coaches by typing the start of one;
-- either side then sends a link request, and the other accepts it in the app. Accepting makes the same link a claimed
-- invite code makes (public.invites), so everything that already follows that link keeps working.
--
-- What a search can learn is kept small on purpose: only signed-in people search, only for the opposite role, at
-- least 3 letters typed, 8 results at most, 300 searches an hour, and a result is the username and nothing else
-- (never an email address).

alter table public.profiles add column username text unique check (username ~ '^[a-z][a-z0-9_]{2,19}$');
-- profiles stays read-only for its owner: the username can only be set through set_username below.

-- One small log for every limit in this file. Nobody can read or write it directly.
create table public.rate_log (
  user_id uuid        not null references auth.users (id) on delete cascade,
  kind    text        not null,
  at      timestamptz not null default now()
);
create index rate_log_user on public.rate_log (user_id, kind, at);
alter table public.rate_log enable row level security;
alter table public.rate_log force row level security;
revoke all on public.rate_log from anon, authenticated;

-- Counts one use of `kind` for the caller; past `max` in `span` it refuses until older uses age out.
create function public.hit(kind text, max int, span interval) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.rate_log r where r.user_id = (select auth.uid()) and r.at < now() - interval '1 day';
  if (select count(*) from public.rate_log r where r.user_id = (select auth.uid()) and r.kind = hit.kind and r.at > now() - span) >= max then
    raise exception 'too many tries';
  end if;
  insert into public.rate_log (user_id, kind) values ((select auth.uid()), kind);
end $$;
revoke all on function public.hit(text, int, interval) from public, anon, authenticated;

-- Sets or changes the caller's username. Returns it, or null when it is taken or reserved. 5 changes a day.
create function public.set_username(name text) returns text
language plpgsql security definer set search_path = '' as $$
declare n text := lower(trim(name));
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  if n !~ '^[a-z][a-z0-9_]{2,19}$' then raise exception 'bad username'; end if;
  perform public.hit('username', 5, interval '1 day');
  if n in ('admin', 'administrator', 'support', 'help', 'staff', 'official', 'moderator', 'system', 'root', 'era', 'eralab',
           'era_lab', 'coach', 'archer', 'archery', 'team', 'info', 'contact', 'noreply', 'no_reply') then
    return null;
  end if;
  begin
    update public.profiles p set username = n where p.id = (select auth.uid());
  exception when unique_violation then
    return null;
  end;
  if not found then raise exception 'no profile'; end if;
  return n;
end $$;
revoke all on function public.set_username(text) from public, anon;
grant execute on function public.set_username(text) to authenticated;

-- Search as you type: usernames starting with what was typed, of the opposite role. A coach needs both sign-in steps.
create function public.find_people(prefix text) returns table (username text, role text)
language plpgsql security definer set search_path = '' as $$
declare p text := lower(trim(prefix)); me text := (select public.my_role());
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  if me is null then raise exception 'no profile'; end if;
  if me = 'coach' and (select auth.jwt() ->> 'aal') is distinct from 'aal2' then raise exception 'second step needed'; end if;
  if p !~ '^[a-z][a-z0-9_]{2,19}$' then return; end if;
  perform public.hit('search', 300, interval '1 hour');
  return query
    select pr.username, pr.role from public.profiles pr
    where pr.username is not null and starts_with(pr.username, p) and pr.id <> (select auth.uid())
      and pr.role = case me when 'coach' then 'archer' else 'coach' end
    order by pr.username limit 8;
end $$;
revoke all on function public.find_people(text) from public, anon;
grant execute on function public.find_people(text) to authenticated;

-- A request to link. A coach sends one for one of their archer profiles; an archer sends one with no profile, and the
-- coach picks which of their archers it is when accepting.
create table public.link_requests (
  id            bigint      generated always as identity primary key,
  from_user     uuid        not null references auth.users (id) on delete cascade,
  to_user       uuid        not null references auth.users (id) on delete cascade,
  from_username text        not null,
  athlete_id    text        check (length(athlete_id) between 1 and 100),   -- set when a coach asks an archer
  athlete_name  text        check (length(athlete_name) between 1 and 100),
  status        text        not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '14 days',
  check (from_user <> to_user)
);
create unique index link_requests_one_pending on public.link_requests (from_user, to_user) where status = 'pending';
create index link_requests_to on public.link_requests (to_user, status);
alter table public.link_requests enable row level security;
alter table public.link_requests force row level security;
create policy "see requests you sent or got" on public.link_requests
  for select to authenticated using (from_user = (select auth.uid()) or to_user = (select auth.uid()));
create policy "withdraw a request you sent" on public.link_requests
  for delete to authenticated using (from_user = (select auth.uid()) and status = 'pending');
revoke all on public.link_requests from anon, authenticated;
grant select, delete on public.link_requests to authenticated;

-- Any problem with the other person gives the same answer, so a request can't be used to learn who is where.
create function public.request_link(target text, athlete text default null, athlete_name text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); mine text := (select public.my_role()); t uuid; trole text; myname text;
begin
  if me is null then raise exception 'not signed in'; end if;
  if mine = 'coach' and (select auth.jwt() ->> 'aal') is distinct from 'aal2' then raise exception 'second step needed'; end if;
  perform public.hit('request', 20, interval '1 day');
  select pr.id, pr.role into t, trole from public.profiles pr where pr.username = lower(trim(target));
  select pr.username into myname from public.profiles pr where pr.id = me;
  if myname is null then raise exception 'choose a username first'; end if;
  if t is null or t = me or trole is not distinct from mine then raise exception 'no such person'; end if;
  if (select count(*) from public.link_requests q where q.to_user = t and q.status = 'pending') >= 20 then raise exception 'no such person'; end if;
  if mine = 'coach' then
    if athlete is null or length(athlete) not between 1 and 100 or athlete_name is null or length(athlete_name) not between 1 and 100 then
      raise exception 'which archer';
    end if;
    if exists (select 1 from public.invites i where i.claimed_by = t) then raise exception 'no such person'; end if;
  else
    if exists (select 1 from public.invites i where i.claimed_by = me) then raise exception 'already linked'; end if;
  end if;
  delete from public.link_requests q where q.from_user = me and q.to_user = t and q.status = 'pending';
  insert into public.link_requests (from_user, to_user, from_username, athlete_id, athlete_name)
  values (me, t, myname, case when mine = 'coach' then athlete end, case when mine = 'coach' then athlete_name end);
end $$;
revoke all on function public.request_link(text, text, text) from public, anon;
grant execute on function public.request_link(text, text, text) to authenticated;

-- Accept or decline a request sent to the caller. Accepting returns the link, like claim_invite does. When a coach
-- accepts an archer's request they say which of their archer profiles it is.
create function public.answer_link(request bigint, accept boolean, athlete text default null, athlete_name text default null)
returns table (coach_id uuid, athlete_id text, name text)
language plpgsql security definer set search_path = '' as $$
declare r public.link_requests; me uuid := (select auth.uid()); mine text := (select public.my_role());
        coach uuid; arch uuid; aid text; nm text; new_code text;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into r from public.link_requests q where q.id = request and q.to_user = me and q.status = 'pending' and q.expires_at > now() for update;
  if not found then raise exception 'request not found'; end if;
  if not accept then
    update public.link_requests q set status = 'declined' where q.id = r.id;
    return;
  end if;
  if mine = 'archer' then
    if r.athlete_id is null then raise exception 'request not found'; end if;
    coach := r.from_user; arch := me; aid := r.athlete_id; nm := r.athlete_name;
  else
    if (select auth.jwt() ->> 'aal') is distinct from 'aal2' then raise exception 'second step needed'; end if;
    if athlete is null or length(athlete) not between 1 and 100 or athlete_name is null or length(athlete_name) not between 1 and 100 then
      raise exception 'which archer';
    end if;
    coach := me; arch := r.from_user; aid := athlete; nm := athlete_name;
  end if;
  if exists (select 1 from public.invites i where i.claimed_by = arch) then raise exception 'already linked'; end if;
  delete from public.invites i where i.coach_id = coach and i.athlete_id = aid and i.claimed_by is null; -- an unused code for the same archer
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') into new_code from generate_series(1, 8);
  insert into public.invites (code, coach_id, athlete_id, name) values (new_code, coach, aid, nm);
  update public.invites i set claimed_by = arch where i.code = new_code; -- the update is what tells the coach "joined"
  update public.link_requests q set status = 'accepted' where q.id = r.id;
  return query select coach, aid, nm;
end $$;
revoke all on function public.answer_link(bigint, boolean, text, text) from public, anon;
grant execute on function public.answer_link(bigint, boolean, text, text) to authenticated;
