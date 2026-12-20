-- Attendance. The coach's records gain the kind 'attendance'. A linked archer can also check in from their own phone:
-- the check-in waits in public.arrivals until the coach approves or rejects it, and is then gone.
-- Design: docs/plans/2026-12-19-attendance-design.md

alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check check (kind in (
  'athletes', 'sessions', 'assessments', 'plans', 'goals', 'progressLogs',
  'checkIns', 'exercises', 'goalTemplates', 'settings', 'range', 'reviews', 'attendance'));

create table public.arrivals (
  archer_id  uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null check (length(id) between 1 and 100), -- made on the phone; becomes the record's id
  coach_id   uuid        not null references auth.users (id) on delete cascade,
  athlete_id text        not null check (length(athlete_id) between 1 and 100),
  at         timestamptz not null, -- when the archer tapped, by their phone's clock
  created_at timestamptz not null default now(),
  primary key (archer_id, id)
);
create index arrivals_coach on public.arrivals (coach_id, at);
alter table public.arrivals enable row level security;
alter table public.arrivals force row level security;
create policy "archer checks in to their coach" on public.arrivals
  for insert to authenticated
  with check (archer_id = (select auth.uid()) and (select public.my_role()) = 'archer'
    and at between now() - interval '7 days' and now() + interval '5 minutes'
    and exists (select 1 from public.invites i
      where i.claimed_by = (select auth.uid()) and i.coach_id = arrivals.coach_id and i.athlete_id = arrivals.athlete_id));
create policy "archer reads own check-ins" on public.arrivals
  for select to authenticated using (archer_id = (select auth.uid()));
create policy "archer removes own check-ins" on public.arrivals
  for delete to authenticated using (archer_id = (select auth.uid()));
create policy "coach clears check-ins" on public.arrivals -- "Delete cloud copy"; answers go through decide_arrival
  for delete to authenticated
  using (coach_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2');
create policy "coach reads check-ins" on public.arrivals
  for select to authenticated
  using (coach_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2');
revoke all on public.arrivals from anon, authenticated;
grant select, insert, delete on public.arrivals to authenticated; -- no update: the time can't be changed once sent

-- 20 waiting per archer and 20 sent a day (each one notifies the coach), then tell the coach. After the insert, so a
-- phone sending the same check-in again (on conflict do nothing) is not counted.
create function public.on_arrival() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if (select count(*) from public.arrivals a where a.archer_id = new.archer_id) > 20 then
    raise exception 'too many waiting check-ins' using errcode = 'check_violation';
  end if;
  perform public.hit('checkin', 20, interval '1 day');
  select i.name into who from public.invites i where i.claimed_by = new.archer_id and i.coach_id = new.coach_id;
  perform public.push_notify('checkin', new.coach_id, jsonb_build_object('name', who, 'at', new.at));
  return null;
end $$;
revoke all on function public.on_arrival() from public, anon, authenticated;
create trigger arrivals_new after insert on public.arrivals for each row execute function public.on_arrival();

-- The coach's answer. The coach's app writes the attendance record itself; this tells the archer and clears the wait.
create function public.decide_arrival(archer uuid, arrival text, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare tapped timestamptz;
begin
  if (select public.my_role()) is distinct from 'coach' or (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'coaches only';
  end if;
  delete from public.arrivals a
    where a.archer_id = archer and a.id = arrival and a.coach_id = (select auth.uid())
    returning a.at into tapped;
  if not found then raise exception 'nothing waiting'; end if;
  perform public.push_notify('answer', archer, jsonb_build_object('ok', approve, 'at', tapped));
end $$;
revoke all on function public.decide_arrival(uuid, text, boolean) from public, anon;
grant execute on function public.decide_arrival(uuid, text, boolean) to authenticated;
