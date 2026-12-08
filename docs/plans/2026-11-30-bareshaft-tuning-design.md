# Bare-shaft tuning, notes, memory and easier sign-in: design

Status: section 2 (test, plot screen, rules, live view) built 2026-12-03; the rules were checked against Easton's guide. Sections 1, 3 and 4 are not built. Written 2026-11-30.

## Goals

1. An archer can run a bare-shaft test in the app, plotting fletched and bare arrows with labels. The app diagnoses the result and suggests fixes. The coach watches live.
2. The archer writes reflection notes. The app keeps a memory of tests, fixes and results, reads the notes with AI, and gets better as data accumulates.
3. Fix the complaint of signing in again and again within one training session, on mixed iPhone and Android devices.

Constraints carried from the app: it runs offline; the device is the working copy; nothing about archers under 18 leaves the device; the server only answers coaches who passed the authenticator step.

## 1. Sign-in and the device

- `AWAY_MS` in `src/sync.js` goes from 45 minutes to 12 hours. An unfinished range session is never signed out. Away time is still noted by `markSeen`.
- The authenticator code is asked only on a new device or after a 12-hour absence. Token refresh keeps the code's authentication level (already true in `token()`).
- The PIN lock stays as the quick unlock. Its default wait becomes 30 minutes while a range session is open, 5 otherwise.
- Face ID / fingerprint unlock is phase 2: checked only on the phone it can be bypassed by editing local storage, so it needs a server check.
- New `src/device.js` detects the platform. iPhone in Safari: show Home Screen install steps (Safari clears a site's storage after about 7 days unused; installed apps are exempt). Android and desktop: call `navigator.storage.persist()`. Push on iPhone stays Home Screen only.
- Unchanged: PIN hashing, sign out everywhere, the sign-out on a refused refresh, the under-18 rule.
- Tests: update the away-time tests in `src/sync.test.js` (12 hours, open session exception); add device detection tests.

## 2. The test, the plot screen and the rules

- A test is a range session (`src/range.js`) with each arrow carrying `kind`: `fletched` or `bare`. A `tuning` block holds the setup at test time (plunger tension, draw weight, point weight, nock height), distance (18 m default, as in Easton's guide), hand, and the notes.
- Plot screen: two large buttons, Fletched (filled dot) and Bare (ring), with counters ("Fletched 2 of 3, Bare 0 of 3"). The choice stays where it was left. Plotting happens at the target after walking up, where the archer sees which shaft has no fletching. Any order works. Tapping a plotted arrow flips its label.
- Verdict needs at least 3 fletched and 3 bare arrows, and warns when the bare group is too scattered to trust.
- New `src/tuning.js`, pure functions with tests: group centres, gap in cm, then Easton's table mirrored for left-handers.
  - Left or right of the fletched group: stiff or weak. Fixes ranked: plunger tension, draw weight, point weight.
  - High or low: nocking point.
  - A gap over about 15 cm at 18 m (scaled with distance): change equipment, do not fine-tune.
  - Centre shot, tiller and brace height cannot be seen in a plot: shown as a low-confidence checklist.
  - Every suggestion carries its source and a confidence.
- Instructions card in Arabic and English, paraphrased from Easton's guide with the source named (the guide is copyrighted: paraphrase, do not copy).
- Live: the archer upload (`src/archer.js`) carries `kind`; the coach's live board shows dots and rings and the running verdict. Coach correction of a label is phase 2 (needs a new coach-to-archer message like migration 0008); for now the coach sends a quick note.

## 3. Notes, memory and AI

- A reflection box at the end of each test, with quick tags (rushed, felt weak, collapsed, clean release), Arabic and English.
- Two readers produce the same tags from a fixed list. On the device: a keyword reader, always, offline. In the cloud: a Supabase function (modelled on `supabase/functions/notify`) sends the note and the test result to a small, fast Claude model that must return only tags from the fixed list and a one-line summary; anything else is rejected. The key is a Supabase secret; per-user rate limit.
- Offline notes are queued and re-read when online; cloud tags replace keyword tags, marked with their source.
- Only consenting adult archers' notes are sent. Under-18 notes never leave the device. Update the privacy text (`src/legal.js`).
- Tags add context to a suggestion; they never override the rules.
- Memory: per archer, each test, fix tried and result (closed, improved, worse). Across archers, counts of how often each fix worked, shown only from 3 cases.

## 4. Trained model (staged)

- Now: store tags, results, which reader made each tag and a consent flag in a training-ready form.
- After a few hundred labelled notes from consenting adults: a script outside the app trains a small multilingual text classifier on the cloud reader's labels, exports it quantised to ONNX (about 20 to 60 MB) and the app runs it with `onnxruntime-web` (already a dependency), replacing the keyword reader.
- After a few hundred completed tests: try a fix predictor and keep it only if it beats the plain counts.

## Build order

1. Sign-in and device (smallest, fixes the complaint).
2. `tuning.js` rules and tests.
3. Plot screen, instructions, notes box, Arabic and English text, Range integration, live upload and board.
4. Memory log and counts.
5. Keyword reader, queue, Supabase function, consent and privacy text.
6. Later: on-device note model; fix predictor.

## Testing

- `node --test` for each pure module, including golden cases from Easton's table (both hands, distance scaling, the 15 cm limit, too few arrows).
- Function tests with fake model replies: valid tags accepted, anything else rejected, minors skipped, queue flushed on reconnect.
- A policy test for any new migration, like `supabase/rls.test.js`.
- Browser check of the plot screen on phone and desktop, English and Arabic, with reduced motion.

## Risks and open points

- Sources: tuning advice comes from Easton and club guides; I have read only excerpts so far. The rules must be checked against the full text before they ship.
- Left- or right-handedness: confirm the athlete profile holds it, else add it to test setup.
- API cost and the model choice for the note reader; consent wording needs the owner's sign-off.
- Easton's limits are for 18 m / 20 yd; other distances are scaled, not published.
- Coach label correction and biometric unlock are deferred.
