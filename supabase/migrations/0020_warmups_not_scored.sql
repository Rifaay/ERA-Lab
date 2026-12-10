-- The coach's "session finished" notification adds up the scored ends only: warm-up ends carry "warmup".
create or replace function public.push_on_session() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text; n int; total int; dist jsonb := new.data -> 'context' -> 'distance_m';
begin
  select i.name into who from public.invites i where i.claimed_by = new.archer_id and i.coach_id = new.coach_id;
  if tg_op = 'INSERT' and new.data ->> 'end_ms' is null then
    perform public.push_notify('started', new.coach_id, jsonb_build_object('name', who, 'dist', dist));
  elsif new.data ->> 'end_ms' is not null and (tg_op = 'INSERT' or old.data ->> 'end_ms' is null) then
    select count(*), coalesce(sum(case when a ->> 'score' = 'X' then 10 when a ->> 'score' ~ '^(10|[1-9])$' then (a ->> 'score')::int else 0 end), 0)
      into n, total
      from jsonb_array_elements(case when jsonb_typeof(new.data -> 'ends') = 'array' then new.data -> 'ends' else '[]' end) e,
           jsonb_array_elements(case when jsonb_typeof(e -> 'arrows') = 'array' then e -> 'arrows' else '[]' end) a
     where a ->> 'score' is not null and e ->> 'warmup' is null;
    perform public.push_notify('finished', new.coach_id, jsonb_build_object('name', who, 'dist', dist, 'arrows', n, 'total', total));
  end if;
  return null;
exception when others then raise warning 'push_on_session failed: %', sqlerrm; return null;
end $$;
