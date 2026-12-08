# Audit fixes, bare shaft sources and adjustment log: plan

Status: approved and built on 2026-12-04, not committed. Finding 14: only the open-session part; the 12-hour sign-out and PIN changes of step 1 are not built. Written against `51bc631`.
Do not commit this file while the findings are open: the repository is public.

## Phase 1: fix the audit's findings

One finding at a time, each with a test that fails first.

| # | Finding | Fix | Check |
|---|---|---|---|
| 1 | Exercises for everyone never sync | `shareable` (`src/sync.js`): apply the athlete rule only when `athleteId` is not empty | test in `sync.test.js` |
| 2 | A second account uploads the first account's records | `keep`: when the user changes and the device holds records, stop sync and ask (question 2) | two-account test |
| 3 | "Delete cloud copy" erases other devices | Leave a "cloud cleared at" marker; a device that sees a newer marker resets its base and does not delete | two-device test |
| 4 | An unreadable list syncs as deletions | While `<key>_corrupt` exists and the list is empty, skip that kind in sync | test |
| 5 | Archer sessions beyond the newest 60 are never copied | On the first pass, page through every row's columns, download those not yet copied | test with 70 rows |
| 6 | Profile or Settings save writes an old copy over newer data | Redraw on sync unless something was typed or changed on this screen; this replaces the `KEEPS_INPUT` list | browser check, both cases |
| 7 | Two sessions in one minute share an id | Add seconds and a random suffix in `newSession` | test |
| 8 | An archer corrected to under 18 stays linked | Saving such a profile unlinks first (needs a connection) | test |
| 9 | Notifications: password alone, any address, no limit | Migration 0014: second step required for coaches, known push hosts only, 10 phones per account | `rls.test.js` |
| 10 | No cap on archer sessions or invites | Migration 0014: row caps per account, set far above real use | `rls.test.js` |
| 11 | An edit made during a sync is overwritten | Before writing, skip records that changed locally since they were compared | test |
| 12 | "Sign out everywhere" reports success offline | Show the failure and stay signed in | test |
| 13 | Erasing the device leaves notifications on | Turn off push and sign out before clearing | test |
| 14 | Archer signed out mid-session | Step 1 plan (`2026-11-30-step1-signin-device-plan.md`), needs its D1 to D4 confirmed | its own tests |
| 15 | A new archer's first week scores 0 on load | No load score before 14 days of history | test |
| 16 | Profile screen loops when the chosen archer is gone | Reset the form once, in an effect | browser check |
| 18 | Offline helper keeps every old release | Delete cached files the new page no longer names | `sw.test.js` |
| 19 | `dompurify` advisory (path unused here) | `npm audit fix`, rebuild | build |

Findings 17 and 20 are covered by phase 2.

## Phase 2: rounds and the adjustment log

Today every arrow of a test is pooled, so arrows shot before a change spoil the verdict after it.

- A round is one end. A test uses at least 6 arrows per end (3 fletched, 3 bare). The verdict reads the current round only.
- After a round: "What did you change?" Choose one fix, its direction and amount, or "nothing, shooting again". A free note is optional. More than one change is allowed but warned: the sources say one at a time.
- Fixes and units: nocking point (mm up or down), plunger spring (turns), centre shot (turns, in or out), draw weight (lb, or limb bolt turns), point weight (grains), tiller (mm), brace height (string twists), string strands, centre serving or nocking point type, nock indexing, rest or clearance, arrow shaft or length, shooting form.
- Stored on the end that was just shot: `end.changes = [{ fix, dir, amount, unit, note }]`. `cleanSession` must keep it. `finish` drops empty ends, so a change is never stored on an empty one.
- History table: round, gap, what changed, result: closer, further, or no clear change. "No clear change" when the movement is smaller than the groups' spread.
- Further: suggest undoing the last change before trying another.
- After the same fix has a clear result twice for one archer, show what it did for them ("1/4 turn moved your bare group about 2 cm"). Counting only; no AI and no trained model.
- Warnings before irreversible or risky changes: cutting arrows cannot be undone; draw weight up by 1 to 2 lb at most.
- After a plunger change, check up and down again.
- Past tests also show under the archer's Results, with delete.
- Switching the test off restores the usual distance and face.
- Files: `tuning.js`, `range.js`, `archer.js`, `TuningViews.jsx`, `screens/Range.jsx`, `screens/Live.jsx`, `screens/ArcherResults.jsx`, `i18n.js` (English and Arabic).

## Phase 3: more sources and fuller coverage

### Sources

| Source | Use | State |
|---|---|---|
| Easton, Arrow Tuning and Maintenance Guide (eastonarchery.com) | bare shaft planing test | read; in the app |
| World Archery, Coaching Manual Level 2, equipment tuning module (extranet.worldarchery.sport) | setup, tiller, brace height, plunger, string, clearance, grouping, barebow | read in part; tables came out garbled in extraction |
| R. Stonebraker, Tuning for Barebow (read from a club's copy) | barebow order, centre shot, rise method | read |

Every number must be checked on the PDF page before it ships. Paraphrase; do not copy text.

### Where they disagree (distance 18 m / 20 yd)

| | Easton | World Archery L2 | Stonebraker (barebow) |
|---|---|---|---|
| Arrows | 3 fletched, 2 bare | 3 fletched, 2 to 3 bare | "several" bare |
| Left or right gap | over 15 cm: change equipment | 5 to 8 cm: large adjustment first; over 8 cm: likely another shaft | within 15 cm can be acceptable |
| First fix | plunger, draw weight, point | draw weight and other large changes; plunger for fine work only | point, draw weight, length; plunger when close |

The app's current order (plunger first) follows Easton. Proposal: order by gap size. Small gap: plunger first. Large gap: draw weight, point, string first. Clearance is checked before advising a new shaft.

### What the checklist will cover

1. Before the test: straight arrows, nocks, nock fit, rest and clearance, brace height in the maker's range, nocking point starting height, centre shot, plunger starting tension, tiller.
2. Up and down: nocking point, then tiller.
3. Left and right: by gap size, as above; string strands, serving, nocking point type; shaft spine and length.
4. Clearance: powder test; a clearance fault can look like a wrong spine.
5. Loose groups: form, release, loose points, damaged fletching, arrow weight.
6. Barebow, chosen from the profile's discipline: centre shot starting off-centre, check at 15 and 30 m, slightly stiff accepted.

Each suggestion shows its source.

## Skipped

AI reading of notes, a trained model, paper tuning, walk-back tuning, compound bows.

## Questions to settle

1. Which left or right limits for recurve? Proposed: warn at 8 cm (World Archery), advise new equipment at 15 cm (Easton).
2. Second account on a device that holds records: proposed: ask, download a backup, then erase before syncing.
3. Order: proposed: phase 1 findings 1 to 9 first, then phase 2, phase 3, then the rest of phase 1.
