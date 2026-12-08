# Step 1: sign-in and device, implementation plan

Status: draft for approval. Nothing is built. Follows `2026-11-30-bareshaft-tuning-design.md`, section 1.
Goal: stop asking for sign-in or the PIN every time the app is closed and reopened during a training session, without weakening the protection of a lost or borrowed phone.

## What reading the code changed

Three findings change what the design doc said.

1. **The PIN is asked on every cold start.** `LockGate` in `src/DeviceLock.jsx` starts with `locked = hasPin()`, so closing the app and reopening it always shows the PIN screen, whatever the "lock after" setting says. That setting only applies when the app stays open in the background. Changing a default alone would not fix the complaint. The lock must decide its starting state from when the app was last open.
2. **Existing PIN users keep their old wait.** `setPin` writes `after` into the lock record, so changing the `?? 5` default in `lock.js` never reaches them.
3. **The open-session exception matters mainly for archers.** `Root.jsx` shows the archer app only while `account()` exists, so an archer signed out mid-session cannot keep plotting. Their arrows stay in `racm_range.live` (sign-out removes only `racm_auth`), but nothing can be plotted or uploaded until they sign in again.

## Decisions to confirm (they differ from the design doc)

| # | Decision | Design doc said | This plan |
|---|---|---|---|
| D1 | Open range session and sign-out | Never signed out | Not signed out for up to 24 hours; a forgotten session cannot keep a lost phone signed in beyond a day |
| D2 | PIN on the phone plotting a session | 30 minutes default | **No PIN while `racm_range.live` exists** (the owner's rule: a locked screen mid-session must not ask for it), for up to 24 hours since the app was last open. Then the PIN applies again. "Lock now" always locks. The phone's own passcode is the guard during that time. With no session open, each user's own wait applies as before |
| D3 | The coach watching the Live board | not stated | No extension in step 1: the coach's phone has no open session of its own, so their own wait applies. Say so if you want the board to count |
| D4 | Closing and reopening the app | not stated | No PIN if the app was last open less than the wait ago; PIN if longer, or if the app was left on the lock screen |

## Files

- Create `src/seen.js`.
- Modify `src/sync.js`, `src/lock.js`, `src/DeviceLock.jsx`, `src/main.jsx`, `src/Root.jsx` (comment only), `src/i18n.js`, `supabase/README.md`.
- Tests go in the existing `src/sync.test.js` and `src/lock.test.js`, which `package.json` already runs. No new test file, so `package.json` is unchanged.

## Task 1: one clock for "last seen" (`src/seen.js`)

```js
// When the app was last open: written every minute while it is visible and whenever it is hidden.
// The sign-out (sync.js) and the PIN lock (lock.js) both read it, so it lives apart from either.
const SEEN = "racm_seen";
export const markSeen = (now = Date.now()) => { try { localStorage.setItem(SEEN, String(now)); } catch { /* storage full */ } };
export const lastSeen = () => { try { return Number(localStorage.getItem(SEEN)) || 0; } catch { return 0; } };
```

In `sync.js`: delete the local `SEEN` and `markSeen`, add `import { markSeen, lastSeen } from "./seen.js"; export { markSeen };` (tests and `Root.jsx` import `markSeen` from `sync`). Keep the `racm_` prefix so "Clear all data" removes it.

## Task 2: the sign-out rule (`src/sync.js`)

```js
export const AWAY_MS = 12 * 3600_000;          // away this long: sign in again
export const OPEN_SESSION_AWAY_MS = 24 * 3600_000; // an unfinished range session holds the sign-in up to a day
export const awayTooLong = (now = Date.now(), open = Boolean(getRange().live)) => {
  const seen = lastSeen();
  return Boolean(account()) && seen > 0 && now - seen > (open ? OPEN_SESSION_AWAY_MS : AWAY_MS); // never noted: stay in
};
```

Add `getRange` to the existing `./storage.js` import. Update the comment above it ("12 hours; 24 with an unfinished range session").

Tests, replacing the 45-minute test in `src/sync.test.js` (the old assertions are relative to `AWAY_MS` and would pass for any value):
- `assert.equal(AWAY_MS, 12 * 3600_000)` and `assert.equal(OPEN_SESSION_AWAY_MS, 24 * 3600_000)`.
- Signed out, or no time noted: false.
- Seen 11 hours ago, no session: false. 13 hours ago, no session: true.
- Seen 13 hours ago with `racm_range` holding `{ live: { session_id: "s" } }`: false. 25 hours ago: true.

## Task 3: the PIN lock decides its starting state (`src/lock.js`)

```js
import { lastSeen } from "./seen.js";
export const SESSION_PIN_FREE_MS = 24 * 3600_000; // an open range session asks for no PIN for up to a day
// How long the app may be away before it asks for the PIN: the user's own wait, or a day while a range session is open.
export const lockMs = (open = false) => (open ? SESSION_PIN_FREE_MS : lockAfter() * 60_000);
// Opening the app (a cold start): locked if "Lock now" or the lock screen was left up, or the app was last open
// longer ago than the wait.
export const lockedOnOpen = (now = Date.now(), open = false) => {
  const l = get();
  if (!l?.hash) return false;
  const seen = lastSeen();
  return Boolean(l.locked) || !seen || now - seen >= lockMs(open);
};
// Remembers that the screen is locked, so closing the app on the lock screen and reopening it still asks for the PIN.
export const setLocked = (locked) => { const l = get(); if (l?.hash) put({ ...l, locked }); };
```

Tests in `src/lock.test.js` (use the existing in-memory `localStorage`; import `markSeen` from `./seen.js`; `setPin("483920")` first):
- No PIN: `lockedOnOpen()` is false.
- PIN, seen 1 minute ago, after = 5: false. Seen 6 minutes ago: true. Never seen: true.
- After = 5 with `open = true`, seen 3 hours ago: false (no PIN during a session). Seen 25 hours ago: true. With `open = false`, seen 3 hours ago: true.
- `setLocked(true)` with `open = true` and seen 1 minute ago: true ("Lock now" wins over the open session).
- `setLocked(true)` then seen 1 minute ago: true. `setLocked(false)`: false.
- `checkPin` keeps the `locked` flag (it spreads the record).

## Task 4: wire the gate (`src/DeviceLock.jsx`)

- Import `lockedOnOpen, lockMs, setLocked as persistLocked` from `./lock` and `getRange` from `./storage` (already imports `clearAllData`).
- Read the last-seen time **in the state initialiser**, not an effect: `Root`'s mount effect rewrites `racm_seen`, and a child effect runs after the parent's initialiser.

```js
const open = () => Boolean(getRange().live);
const [start] = useState(() => lockedOnOpen(Date.now(), open()));
const [opened, setOpened] = useState(!start);
const [locked, setLocked] = useState(start);
```

- Warm resume (the phone comes back after its screen was locked): replace `lockAfter() * 60_000` with `lockMs(open())`, so an open session never re-locks on resume, and call `persistLocked(true)` wherever `setLocked(true)` runs (resume after the wait, and "Lock now").
- `onOpen` of the lock screen: call `persistLocked(false)` as well as `setLocked(false)`.
- Check `main.jsx`: `LockGate` wraps `Root`, so `Root` mounts only after `opened`; the heartbeat does not run during a cold-start lock screen.
- Edge: a phone left showing the lock overlay keeps its heartbeat running (the children stay mounted). The persisted `locked` flag is what makes a later cold start still ask for the PIN.
- The "lock after" select keeps its options (1, 5, 15, 30); add a short hint under it that an open range session keeps the app unlocked, so a locked screen mid-session does not ask for the PIN. English and Arabic strings go in `i18n.js` next to `l.after`.

## Task 5: keep the data and avoid the iPhone trap (`src/main.jsx`, `src/Root.jsx`)

- Ask the browser to keep the app's storage, once at start: `navigator.storage?.persist?.().catch(() => {})`. No platform branch is needed, and there is no new `device.js`.
- iPhone install hint: reuse `needsHomeScreen()` from `src/push.js` (it already tests the iPhone user agent and `navigator.standalone`). Show a dismissible hint, once, on iPhone Safari.
- **Verify before shipping:** whether the Home Screen app shares storage with the Safari tab. I believe it does not. If it does not, an existing user who installs lands in an empty app, and archers under 18 exist only on the device. So the hint must say, in this order: back up first (the app's backup file), add to Home Screen, open it from there, restore. For a device with no athletes yet, the hint is just the two install steps.
- Strings in English and Arabic in `i18n.js`. `i18n.js:471` already has a similar `homeScreen` sentence for notifications; reuse its wording.

## Task 6: words that mention the old rule

- `src/Root.jsx` line 20 comment: 45 minutes becomes 12 hours (24 with an unfinished range session).
- `supabase/README.md` line 87: "The 45-minute sign-out" becomes "The sign-out after a long absence".
- `src/sync.js` comment above `AWAY_MS` (Task 2).
- `legal.js` and `i18n.js` do not mention 45 minutes, so `UPDATED` (recorded at sign-up) is not touched. `floorplan/index.html` is generated: leave it.

## Verification

Automatic: `npm test` (all existing tests still pass, the new ones added above), `npm run lint`, `npm run build`.

In the browser (dev server), with a PIN set and a test session: reopen within the wait (no PIN), after the wait (PIN), after leaving the lock screen open and reloading (PIN), with an open session at 20 minutes (no PIN). English and Arabic.

Needs a real phone and the live project, which I cannot do from here:
- **iPhone:** does the Home Screen app share storage with Safari? Install on a test phone and check whether the athletes appear.
- **Authenticator level across a token refresh:** the design depends on the code's level surviving a refresh (`token()` keeps `aal` from the new token, else the old one). Wait past one token lifetime on the live project, then decode the claim and confirm `aal2`.
- **Project settings:** check the Supabase auth settings for any session timebox or inactivity timeout, which would sign people out regardless of this change.

## Out of scope for step 1

Biometric unlock (phase 2: needs a server check), coach correcting labels, anything about tuning, notes or AI.

## Risks

- A phone left on the lock screen, then killed, is covered only by the persisted `locked` flag. If storage is cleared, the PIN is still set only if the lock record survives, so no new gap appears.
- No PIN during an open session means anyone who unlocks the phone's screen can open ERA Lab and see the athletes while a session is open (a coach's phone holds all of them). The phone's own passcode is the only guard then. The 24-hour cap and "Lock now" bound it. Ending the session, or finishing the session, restores the normal wait at once.
- The 12-hour sign-out is a security setting the owner chose before: confirm 12 hours is acceptable.
