-- AI planning usage: one row per coach per month (calls and tokens), so a limit can be chosen once the real cost is
-- known. No limit is enforced yet. Only the Edge Function (service role) writes it; a coach can read their own count.
-- Counts only: no text, no names, nothing an archer typed or shot.
create table public.ai_usage (
  coach_id      uuid   not null references auth.users (id) on delete cascade,
  month         date   not null check (month = date_trunc('month', month)::date),
  calls         int    not null default 0 check (calls >= 0),
  input_tokens  bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  primary key (coach_id, month)
);
alter table public.ai_usage enable row level security;
alter table public.ai_usage force row level security;
create policy "coach reads own usage" on public.ai_usage for select to authenticated
  using (coach_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2' and (select public.my_role()) = 'coach');
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
grant select on public.ai_usage to service_role;

-- Adds one call to this month's row and returns this month's call count. One statement, so two calls at once both count.
create function public.ai_usage_add(coach uuid, in_tokens bigint, out_tokens bigint) returns int
language sql security definer set search_path = '' as $$
  insert into public.ai_usage as u (coach_id, month, calls, input_tokens, output_tokens)
  values (coach, date_trunc('month', now() at time zone 'utc')::date, 1, greatest(in_tokens, 0), greatest(out_tokens, 0))
  on conflict (coach_id, month) do update
    set calls = u.calls + 1, input_tokens = u.input_tokens + excluded.input_tokens, output_tokens = u.output_tokens + excluded.output_tokens
  returning calls
$$;
revoke all on function public.ai_usage_add(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.ai_usage_add(uuid, bigint, bigint) to service_role;
