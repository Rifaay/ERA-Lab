# A visual, playful home dashboard for the coach and the archer

## Context
The coach and the archer should see a dashboard first after signing in. Today the coach's Today screen is a long page and the app reopens on the last screen used; the archer app has no dashboard and opens on Range. You want it **visual** (column charts and target-face arrow patterns) and **playful**.

## When the dashboard opens (both apps)
- After any sign-in, and on the first open of each day. A reopen the same day keeps your place (the archer app starts remembering its tab).
- **A session being shot wins:** if one is open, the app opens on Range.
- Resuming from the background on a new day also goes to the dashboard, except from Range, video review, the planner or the archer profile form, or while a session is open.
- An emailed confirm or reset link still opens Settings.

## Coach: Today
Date, then the invite requests and "shooting now" banners as now. Then tiles:

| Tile | Picture | Opens |
|---|---|---|
| Today's session (wide) | planned arrows for the next 7 days as columns, today highlighted; focus and plan name | that plan (Plans if several) |
| Team readiness | one column per archer, best to worst, with the average | Team |
| Arrows, last 7 days | one column per day, with the total | Team |
| Latest patterns (wide) | a row of small target faces, each archer's last session with its arrows | that archer |
| Next competition (wide) | days left as a big number over a target-ring backdrop | its plan |

"Latest patterns" is **my addition**, to give the coach the target faces you asked for.

Nothing is deleted: the archer list (Needs you / Readiness / Arrows) and the 8-week chart move to a new **Team** screen, with Back. Because you left "Needs you" off, who needs attention is one tap away, not on the first screen.

## Archer: new Today tab
Bottom bar: Today · Plan · **Range** (still in the middle) · Results · Me.

| Tile | Picture | Opens |
|---|---|---|
| Last session (wide) | the target face with every arrow and the group oval; score per end as columns | Results |
| Today's plan | planned arrows for the next 7 days as columns | Plan |
| This week | arrows shot per day as columns, with a line for the planned total | Results |
| Next competition (wide) | days left over a target-ring backdrop | Plan |

Below: **Start shooting** (**Continue** if a session is open).

A session scored on the keypad has no arrow positions, so its face is empty and says "scores only". With no data yet, a tile shows an empty face and one line on how to fill it.

## Playfulness
- Columns spring up one after another with a small overshoot.
- Arrows drop onto the face one by one and settle.
- A tile squashes slightly under the finger.
- Plays when the screen is opened, not again when a sync redraws it. With "reduce motion" on, nothing moves.
- Big numbers, the app's own colours and ring colours. No sounds, no confetti, no new mascot.

## How
- **Columns are plain CSS bars** (`MiniColumns` in `src/components/parts.jsx`), not the chart library. That library is the heaviest part of the app and would undo the recent speed-up of the first screen.
- **Faces reuse** `TargetFace` (`src/TargetFace.jsx`) and `dispersion` (`src/overview.js`).
- **Motion** goes in `useEntrance` (`src/entrance.js`, already uses animejs), so it follows the existing rules for replay and reduced motion. The press squash is CSS `:active`.
- `Tile` in `parts.jsx`, built on the existing `Button`, with a text description of each picture for screen readers.
- `src/screens/CoachDashboard.jsx` becomes the tiles; new `src/screens/Team.jsx` takes the list and chart as they are.
- `src/App.jsx`: `team` screen in the Today stage, `UP.team = "dashboard"`, start screen.
- New `src/screens/ArcherHome.jsx`; `src/ArcherApp.jsx`: tab, start tab (closing an open Me page first).
- Start rule: a small tested `openOn` in `src/ui.js`, storing the day; `src/sync.js` clears it at a new sign-in (where it already sets `loggedOut: false`).
- Data: `sharedPlans`/`loadSharedPlans`, `summary`/`shotIn`, `planWeek`/`isoDay`, `dayFilled`. The "arrows this week" sum moves out of `ArcherPlan.jsx` for both to use.
- `src/index.css`: the bar's `.four` rules (including the side-bar one at 900px and up) become `.five`. `src/i18n.js`: English and Arabic words.

No database or Supabase change.

## Order of work
1. Branch `feat/home-dashboard` off `main`; save this design in `docs/plans/2026-12-19-home-dashboard-design.md`.
2. Start rule and its test, shared pieces (`Tile`, `MiniColumns`, motion), coach screens, archer tab.
3. Verify, commit, open a pull request. Merging (which publishes) waits for your yes.

## Verification
- `npm test`, `npm run lint`, `npm run build`.
- In a real browser with the `verify` skill and invented archers, coach and archer, at phone and wide sizes, English and Arabic:
  - new day vs same-day reopen (by setting yesterday's date in storage), resume, sign-in with the fake cloud, open session;
  - every tile's destination, Back from Team;
  - empty, keypad-only and many-archer data; reduced motion.
- Screenshots sent to you. Not covered: a real phone and the live sign-in.
