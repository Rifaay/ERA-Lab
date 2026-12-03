-- Anyone who signs up can write records, so each account has a ceiling: 20,000 records and 100 MB of stored data.
-- Real use is far below both (a plotted session is a few KB). Without a ceiling one script could fill the project's
-- database for every coach. Checked once per statement, so saving a record that already exists passes at the ceiling.
-- shortcut: the ceiling is per account; stopping many scripted accounts needs sign-up closed or a CAPTCHA.
create or replace function public.cap_records() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.records r
    where r.coach_id in (select n.coach_id from new_rows n)
    group by r.coach_id
    having count(*) > 20000 or sum(pg_column_size(r.data)) > 100 * 1024 * 1024
  ) then
    raise exception 'record limit reached' using errcode = 'check_violation';
  end if;
  return null;
end $$;

create trigger records_cap_insert after insert on public.records
  referencing new table as new_rows for each statement execute function public.cap_records();
create trigger records_cap_update after update on public.records
  referencing new table as new_rows for each statement execute function public.cap_records();
