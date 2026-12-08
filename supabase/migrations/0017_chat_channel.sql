-- Live chat between a coach and the archer they are linked to, while a session runs. It uses Realtime Broadcast on a
-- private channel named "chat:<archer's user id>": messages go from phone to phone and are never written to any table.
-- Who may join (read and send) is decided here. Needs Realtime's "Allow public access" switched off, so channels are private.

create function public.chat_allowed(channel text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare a uuid;
begin
  if (select auth.jwt() ->> 'aal') is distinct from 'aal2' or channel !~ '^chat:[0-9a-f-]{36}$' then return false; end if;
  a := substr(channel, 6)::uuid;
  return a = (select auth.uid()) -- the archer
    or exists (select 1 from public.invites i where i.coach_id = (select auth.uid()) and i.claimed_by = a); -- their linked coach
end $$;
revoke all on function public.chat_allowed(text) from public, anon;
grant execute on function public.chat_allowed(text) to authenticated;

-- The realtime schema only exists on Supabase; the local policy tests skip this part.
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute $p$create policy "chat read" on realtime.messages for select to authenticated
      using (extension = 'broadcast' and (select public.chat_allowed((select realtime.topic()))))$p$;
    execute $p$create policy "chat send" on realtime.messages for insert to authenticated
      with check (extension = 'broadcast' and (select public.chat_allowed((select realtime.topic()))))$p$;
  end if;
end $$;
