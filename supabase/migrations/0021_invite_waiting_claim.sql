-- A waiting claim (pending_by, 0016) is written only by claim_invite, for the person calling it. The rule for a coach's
-- own inserts stopped them setting claimed_by but not pending_by, so a coach could insert an invite already "waiting"
-- for any account id (a link request shows it), read that person's email from pending_claims and approve the link.
drop policy "coach manages own invites" on public.invites;
create policy "coach manages own invites" on public.invites
  for all to authenticated
  using      (coach_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2' and (select public.my_role()) = 'coach')
  with check (coach_id = (select auth.uid()) and (select auth.jwt() ->> 'aal') = 'aal2' and (select public.my_role()) = 'coach'
    and claimed_by is null and pending_by is null);
