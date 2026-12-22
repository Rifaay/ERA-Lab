# Attendance: design

Agreed with Ahmed on 2026-12-19.

## What it does

- The coach marks who came and when.
- A linked adult archer can tap "I'm here"; the coach approves or rejects it.
- Both sides get notifications.

Decided: arrival time only (no leaving time, no late/on-time); several practices a day are allowed; an offline check-in
keeps the time the archer tapped. Under-18s have no sign-in, so the coach enters theirs.

## Data

**Attendance record** (coach's device, synced): `{ id, athleteId, at, by }`. `at` is epoch ms; `by` is `"coach"` or
`"archer"`. One record is one arrival; no record means absent. There is no practice/session object.

- New entry `attendance` in `KEY` (`storage.js`), so backup, restore and sync pick it up. `checkIns` is already taken by
  goal check-ins.
- Add it to the list in `deleteAthlete`.
- Under-18 records stay on the device (the existing `shareable` filter in `sync.js` does this).
- Checked when a record is written (coach mark or approve): another record of the same archer within one hour is the same
  arrival, so nothing is added. A record with the same `id` is overwritten, not a duplicate. Approving a check-in that a
  coach mark already covers only clears it.

**Waiting check-in** (server): `public.arrivals (archer_id, id, coach_id, athlete_id, at timestamptz, created_at)`,
primary key `(archer_id, id)`. A row exists only while it waits. `archer_id` and `coach_id` both
`references auth.users (id) on delete cascade`, so deleting an account removes them.

## Migration 0022 (own `db/` PR)

1. Add `attendance` to the `records.kind` check.
2. Create `arrivals` with RLS:
   - a linked archer inserts, reads and deletes their own rows, only for their own coach and profile (as in
     `archer_sessions`);
   - a coach with both sign-in steps reads rows addressed to them, and can delete them ("Delete cloud copy");
   - `at` must be between 7 days ago and 5 minutes ahead; at most 20 waiting rows per archer, and 20 sent a day.
3. `decide_arrival(archer uuid, id text, approve boolean)`: coach only, both sign-in steps, own rows only. Sends the
   archer's notification, then deletes the row.
4. Trigger on insert: `push_notify('checkin', coach_id, { name, at })`, name taken from `invites`.

Add `delete from arrivals` to the `beforeEach` in `supabase/rls.test.js`. Tests go there: another coach, another archer, an unlinked archer, a one-step coach, the time limits.

## Notifications

| Kind | Goes to | When | Text |
|---|---|---|---|
| `checkin` | coach | a check-in reaches the server | "{name} is here" / "Checked in at {time}. Approve it in ERA Lab" |
| `answer` | archer | the coach decides | "Attendance confirmed" or "Attendance not confirmed", with the time |

- `messages.js`: add both to `KINDS`, with English and Arabic text. `message()` takes the phone's `tz` to format the time.
- Phones already signed up have no switch for the new kinds. A kind missing from `prefs` counts as on, both in
  `index.ts` (`!== false`) and on the Notifications screen.
- `decide_arrival` answering `nothing waiting` on a retry means it is already done.
- These all ship in the app PR, and `notify` is deployed from it.
- `index.ts`: allow the two kinds and pass `s.tz` to `message()` (it passes only the language today).
- `i18n.js`: switch labels under `push.kinds` and `push.about`, both languages.
- An offline check-in notifies when it is sent, and shows the time tapped.
- Marking by the coach sends nothing.

## Screens (`feat/` PR)

- **Coach Today:** an Attendance tile (today's count) and a card of waiting check-ins with Approve and Reject, shaped
  like the invite `Claims` card.
- **Attendance screen:** date (native input, today by default) and the archers. Tap marks the chosen date at the current time of day; the time is editable
  (native input); tap again removes; "add another" records a second practice. Opened through `go()`, so Back works.
- **Archer Today:** "I'm here" button, then "Waiting for your coach". Hidden when not linked.
- **Archer profile:** the days attended this month.

Approve writes the local record with the check-in's `id`, then calls `decide_arrival`. If the call fails, approving again
overwrites the same record.

## Offline and leaving

- A check-in with no signal is kept on the archer's phone and sent when the connection returns. One older than 7 days is
  refused; the archer is told and it is dropped.
- `leaveCoach` and "Delete cloud copy" also remove `arrivals` rows.
- Add attendance to the list of stored data in `legal.js`.

## Release order

1. Run migration 0022 on the live project. The current app keeps working with it.
2. Deploy the `notify` function:
   `npx supabase functions deploy notify --project-ref snljkhitklnfezxbhirv --no-verify-jwt --use-api`
3. Merge the app PR. Note the migration and deploy dates in `supabase/README.md`.

## Not in this version

Leaving time, late/on-time, attendance reports or export, and an archer's view of their own history.
