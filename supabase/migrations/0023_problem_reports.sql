-- Crash reports and users' "report a problem" notes, for the maintainer only. Anyone may add one (the app is also
-- used signed out); nobody can read, change or delete them through the app's key. Read them in the Supabase dashboard.
create table public.problem_reports (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  status      text not null default 'new',
  kind        text not null check (kind in ('crash', 'feedback')),
  message     text not null default '' check (char_length(message) <= 2000),
  screen      text not null default '' check (char_length(screen) <= 80),
  target      text not null default '' check (char_length(target) <= 300),
  stack       text not null default '' check (char_length(stack) <= 1200),
  app_version text not null default '' check (char_length(app_version) <= 40),
  agent       text not null default '' check (char_length(agent) <= 160),
  lang        text not null default '' check (char_length(lang) <= 5)
);
create index problem_reports_new on public.problem_reports (created_at desc);
alter table public.problem_reports enable row level security;
revoke all on public.problem_reports from anon, authenticated;
grant insert (kind, message, screen, target, stack, app_version, agent, lang) on public.problem_reports to anon, authenticated;
create policy "anyone can report" on public.problem_reports for insert to anon, authenticated with check (true);

-- shortcut: one ceiling for everyone, so a flood blocks real reports for up to a day; add a CAPTCHA if that happens.
create or replace function public.cap_problem_reports() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.problem_reports where created_at > now() - interval '1 day') > 500 then
    raise exception 'report limit reached' using errcode = 'check_violation';
  end if;
  return null;
end $$;
revoke all on function public.cap_problem_reports() from public, anon, authenticated;
create trigger problem_reports_cap after insert on public.problem_reports
  for each statement execute function public.cap_problem_reports();
