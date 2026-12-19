# Compare shots: design

Status: approved by the coach, not built. Part of the video analysis roadmap (Now: "Compare two clips, lined up at release").

## Goal

Let the coach watch two clips together, lined up at the release, to see what differs: a good shot against a faulty one, today against last month, or one archer against another.

## Decisions

- **Approach:** a new Compare screen. Not a split view inside Analyse (the Labeller is 711 lines of touch handling and easy to break). A faded-overlay toggle can come later.
- **First use:** one archer, two shots. Two different archers are allowed from the start, with a note (see below).
- **Entry:** "Compare with…" in the Analyse top bar, next to Notes. No tick-two-in-list flow.
- **Privacy:** everything stays on the device. Nothing new syncs, nothing is uploaded. Free clips (people not on the roster) are never offered.

## Flow

1. In Analyse, the coach taps **Compare with…**. The screen first saves pending edits (Analyse saves 700 ms after the last change and drops anything newer when it closes).
2. A sheet asks: **Same archer** or **Another archer**.
3. Same archer: that archer's other clips, newest first. Each row shows end and arrow, score, verdict and date. The shot with the opposite verdict is listed first as the suggestion.
4. Another archer: choose the archer with the chooser the Clips screen uses, then the same clip list.
5. A clip with no release mark is greyed ("Release not marked"). Tapping it offers to open that clip in Analyse.
6. Choosing a clip opens Compare with the open clip on top. Back returns to the same clip in Analyse.

## Compare screen

- Stacked on a phone in portrait, side by side on a desktop or in landscape.
- One scrubber centred on the release (about -2 s to +1 s) and one play, frame-step and speed control (1/8, 1/4, 1/2, 1x). Both clips move together. A clip that ends first holds its last frame.
- Under each clip: end and arrow, score, verdict, faults, date.
- A short row below shows hold time and draw time for each clip (from `shape()` in `review/learn.js`) and the difference.
- Two different archers: a note says body size and camera position differ, so compare timing, not angles. Angles are not shown yet.
- No release mark means no sync. Clips are never lined up by their start, because the timing would mislead.

## Technical notes

- New `src/screens/Compare.jsx` and `src/compare.js` (pure alignment maths: offset of each clip from its release, clamping at clip ends, one shared time to two seek positions). `compare.test.js` covers offsets, clamping and a missing release.
- Route and Video-stage entry in `App.jsx` (the stage currently lists `clips` and `review`).
- Button and sheet in `review/Labeller.jsx`; English and Arabic text in `i18n.js`.
- Data: clips come from `clipStore.getClip` / `listClips`. The release time and `playback_fps` come from the clip's saved labels (`labels.phases` where `key` is `release`, `start_s`). Clips with no saved labels have no release mark by definition.
- Keeping two `<video>` elements in step: start both from their aligned positions, play at one rate, and correct drift of more than one frame on `requestVideoFrameCallback`. Stepping and scrubbing seek both. This needs a real-phone check.
- Follows the app's native-feel rules (`CLAUDE.md`): Back works through `go()`, the sheet uses `Sheet.jsx`, targets are at least 44 px, controls react on `:active`.
- No new dependencies.

## Not in the first version

- Body-point skeletons on each clip, and angle readings.
- A faded overlay of one clip on the other.
- Saving the pair as a still for the report.
- Choosing the pair from the Clips list.

## Risks and open checks

- Two videos staying in step on a phone, especially with 60 fps clips and slow speeds.
- Clips with no saved labels are common (phone clips that were only quick-tagged), so the "Release not marked" path will be seen often. If that is too many, a later step could offer to find the release automatically.
- Camera position differs between clips, which limits what can be read from a side-by-side.
