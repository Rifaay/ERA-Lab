# Compare shots: implementation plan

Status: draft for approval. Nothing is built. Design: `2026-12-18-compare-shots-design.md`.
Branch for the work: `feat/compare-shots`, off `main`, after the design PR merges. One PR. No `db/` change, no new dependency.

## Order of work

Each step ends with `npm test` and `npm run lint` passing. Steps 1 and 2 have no screen, so they are safe to build first.

### 1. The alignment and listing logic: `src/compare.js` + `src/compare.test.js`

Pure functions, no React, so they can be tested with `node --test`.

- `releaseOf(clip)` returns `{ t, fps }` from `clip.labels` (`phases` entry with `key: "release"`, its `start_s`, and `playback_fps`), or `null` when the clip has no labels or no release.
- `span(a, b)`: the shared time range, in seconds from the release, that the scrubber covers: about -2 s to +1 s, narrowed to what the two clips actually hold.
- `positions(s, a, b)`: shared time `s` to the playback position of each clip, clamped to `[0, duration]` so a clip that runs out holds its last frame.
- `pickList({ clips, reviews, current, athleteId })`: the clips offered in the sheet. Drops the open clip and every free clip (`free: true`), newest first, each with `ready` (has a release) and its verdict, faults and linked arrow from the review record. The first ready clip whose verdict is the opposite of the open clip's is flagged `suggested`.
- `timingRow(a, b)`: hold and draw time for each clip and the difference, using `shape()` from `review/learn.js`. A value that is missing stays `null`.

Tests: positions at the release, before the start and after the end; a missing release; free clips never listed; the suggestion picks the opposite verdict and skips unready clips; `timingRow` with a missing phase.
Add `src/compare.test.js` to the list in the `test` script in `package.json` (the list is explicit; a new file is not picked up on its own).

### 2. Text: `src/i18n.js`

A new `cmp` block next to `lab`, in English and Arabic: the button, the sheet title and its two choices, "Release not marked" and its action, row labels (hold, draw, difference), the different-archers note, Back, and the empty list. `i18n.test.js` fails if the two languages differ, which catches a missed Arabic string.

### 3. The Compare screen: `src/screens/Compare.jsx` + `src/screens/compare.css`

- Props: `tr`, `lang`, `onBack`. The two clip ids come from `getUi().cmpA` and `getUi().cmpB`, as Review reads `labClip`, so a reload reopens the pair.
- Loads both with `getClip`, makes object URLs and revokes them on leave, as `Player` in `Clips.jsx` does.
- Two `<video muted playsInline>` elements. Playing starts both from their aligned positions at one rate. On each frame (`requestVideoFrameCallback`) the second is nudged only if it drifts more than one frame from where the first says it should be. Pausing, stepping and scrubbing seek both. Stepping uses the first clip's `fps`.
- One scrubber and one control row: play or pause, step back, step forward, speed 1/8, 1/4, 1/2, 1. A clip past its end holds its last frame.
- Under each picture: end and arrow, score, verdict, faults, date (reuse the strings from `tr.clips`). Below both: the `timingRow`. For two different archers, the note about body size and camera position.
- Layout: stacked in portrait, side by side from the width where the app already goes wide (`useWide`) or in landscape. Controls under the pictures, inside the thumb's reach.
- Follows the app's native-feel rules: 44 px targets, `:active` states, Back through browser history, no custom control where the platform has one.

### 4. "Compare with…" in Analyse: `src/review/Labeller.jsx`, `src/screens/Review.jsx`

- A button in `lb-hd` next to Notes. It calls a new prop `onCompare`.
- `onCompare` first awaits `keep()` (Analyse saves 700 ms after the last edit and drops anything newer when it closes), then opens the sheet.
- The sheet uses `Sheet.jsx` and the archer chooser `Who` from `RangePickers.jsx`: two choices, then the clip list from `pickList`. A greyed row shows "Release not marked"; tapping it offers to open that clip in Analyse (`setUi({ labClip })`).
- Choosing a clip: `setUi({ cmpA: current, cmpB: chosen })`, close the sheet, `go("compare")`.
- `Review.jsx` passes `onCompare` and `onGo` down from `App.jsx`.

### 5. Wiring: `src/App.jsx`

- Add `"compare"` to the `review` stage's `screens`, import `Compare`, render it as `screen === "compare"` with `onBack={() => go("review")}`.
- It needs no archer chosen and holds no typed input, so `KEEPS_INPUT` and `NEEDS_ARCHER` stay as they are. Check that the review stage still shows no tabs (it is in the list that hides them).

### 6. Check in the browser (use the `racm-app:verify` skill)

- Make two short test videos with `ffmpeg` (a moving shape is enough), import them with invented archers, mark a release in each, then compare.
- Phone size and desktop size; English and Arabic (RTL); Back from Compare returns to the same clip; the sheet closes with Back; a reload reopens the pair.
- Clip with no release: greyed, with the action. Free clip: not offered. Two archers: the note shows.
- Slow speed (1/8) and a clip that ends first: no drift, no blank frame.

### 7. Ship

`npm test`, `npm run lint`, `npm run build`. Push `feat/compare-shots`, open one PR, squash-merge, delete the branch.

## Not in this plan

Body-point skeletons and angles, the faded overlay, saving the pair for the report, a Compare entry in the Clips list, and finding the release automatically for unmarked clips.

## Risks

- **Two videos in step on a phone** is the main risk. The step 6 browser check cannot prove it on a real phone; the coach should try it on theirs (1/8 speed, 60 fps clips) before it is called done.
- **Safari and iPhone:** two videos playing at once is more restricted there. If the second drifts or stalls, the fallback is to step both on one clock with seeks only (no live playback) at slow speeds.
- **Many unmarked clips** make the greyed rows common. If so, the next feature to build is finding the release without opening Analyse.
