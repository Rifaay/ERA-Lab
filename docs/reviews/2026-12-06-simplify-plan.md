# ERA Lab: simplify, icons, keep the look. Plan, 2026-12-06

Built from screenshots of every coach screen (18) at phone 390 and desktop 1280, plus the archer's four tabs.
Brand stays (DESIGN.md): black, blue, red, yellow, Barlow Condensed uppercase. Do not `git add docs/`.

## What the screenshots show

| Screen | What makes it heavy |
|---|---|
| Today | Big banner, three tiles, bar chart and a list with bars: five blocks before the first archer. "Readiness 100" wraps to "10 / 0" at 390 |
| Archers (list) | Fine. Two filters and a search; the tabs "Needs you / Own app" repeat what the badges say |
| One archer | Row labels in tiny capitals wrap ("READINES S"); every row is a sentence; five rows say "not yet" |
| Sessions | Now history only. Each row has four buttons and a date, type, minutes, arrows and score badge |
| Assess | 24 rows of 1 to 5 squares, a long scroll |
| Goals | Cards of two to four sentences each, two buttons each |
| Stats, Report | Long pages; report has 7 toggles, a paragraph, then the preview |
| Profile | Nine fields in one scroll, two note boxes |
| Range setup | Six chip rows before Start; at 844 px high Start is already at the fold |
| Plans, Planner | Competition form, two buttons, a paragraph about the calendar |
| Clips | Two paragraphs, a grey card with three lines, then a note about storage |
| Desktop, all | Content sits in a narrow column left of centre; the side rail is icons with labels, good, but pages are not using the width |

## Rules for every screen

1. One job per screen, one blue primary button, everything else a quiet icon button with a tooltip and label for screen readers.
2. A sentence becomes an icon plus a number or a word. Explanations move behind a "?" (the Help sheet exists).
3. Rows tell one fact large and two small. Row actions go in one "More" menu (the three-dot icon).
4. Rows open on tap. No row shows more than one button.
5. Forms show the three fields people change, the rest under "More details".
6. Desktop uses two columns where phone has one; text lines never wider than 70 characters.
7. Icons: the app has 27 (home, target, archer, assess, clip, calendar, chart, settings, search, plus, import, download, play, eye, moon...). Add about 12 in the same stroke style: more (three dots), edit, trash, share, filter, bow, clock, flag, bell, lock, help, link. They are drawn as inline SVG, so the page policy is not affected.

## Screen by screen

| Screen | Change |
|---|---|
| Today | One header line (state, date). Three figures stay as icon tiles (arrows, shot, readiness) with last-week arrows. The chart moves below the archer list. Archers first: name, score, one status dot, no bars |
| Archers | Drop the "Needs you / Own app" tabs for two icon filters. Archer rows show initials, name, average and one status dot |
| One archer | Header: name, stage chip, edit icon. Four large icon tiles (Sessions, Assess, Goals, Report) in a 2 by 2 grid replace the rows of sentences; each tile shows its one number. "Last session summary" stays the one primary button |
| Sessions | Row: date, score, small type icon. Tap opens the summary. PDF, video link, file and delete in the More menu (Ariakit menu) |
| Assess | One domain per screen with a progress dot row; larger 1 to 5 buttons; saves per domain |
| Goals | Card: icon for kind, name, a progress bar, one number. Detail opens on tap. Suggested goals become a short chip list |
| Stats | Keep the black card. Cut the paragraphs under the bars; the legend becomes icons with the number |
| Report | Choices as an icon row (week, month, year, all); toggles collapse to "What to include" menu; one Save as PDF button |
| Profile | Name, birth date, discipline, stage on top; everything else under "More details" |
| Range setup | Distance, face, arrows per end visible; session type and bare shaft test under "More"; Start button pinned (done in Phase 1, extend to desktop) |
| Plans | Plan card shows season bar and archer avatars (already); remove the swipe sentence; "New plan" is the one button |
| Planner | Competitions form becomes a sheet opened from a flag icon; the two paragraphs go to "?" |
| Clips | Two buttons (Record, Import) with icons; one line of status; storage notes behind "?" |
| Exercises | Chips become an icon filter row; rows open a sheet |
| Settings | Already a list; add icons per row |
| Archer app | Already close to the target. Same icon tiles on Me; Results rows open the summary (done) |

## Desktop

- Side rail stays. Pages become two columns from 1024 px: list on the left, selected item on the right (Archers list and one archer; Sessions list and summary; Plans and planner).
- Header shows the page title and the primary action on the right, the same place on every screen.

## Libraries

- Ariakit (installed): menu for the More button, tabs for the archer page, dialog for sheets. It writes no styles, so it works with the page policy; to be checked in the built app on first use.
- No other library. Icons stay our own set.

## Order (each step: test first for logic, browser check at phone and desktop in English and Arabic, then you decide on the push)

1. Icons and the More menu on Sessions (the pattern everything reuses).
2. Archer page tiles; Today reordered; fix the two wrapping labels.
3. Profile, Range setup, Report: fields and toggles folded.
4. Text cut: Clips, Planner, Plans, Goals paragraphs to "?" or removed.
5. Desktop two columns.
6. Accessibility pass (focus rings, 44 px targets, red contrast) and Hallmark re-run.

## Not decided yet

- The words on the four archer tiles and which one number each shows.
- Whether Assess may save one domain at a time (changes how old assessments read).
- Whether the "Own app / Needs you" filters are used at all (they cost a row and two taps).

## Changes after wireframe review (2026-12-07)

1. Bottom bar: floating dock, active place grows into a pill that slides, Range stays the centre with a "shooting now" badge.
2. Fonts unchanged.
3. Bar replanned: same five places; Range badge is new; labels only on the active place.
4. Summary and stats top cards scaled down (tile height 96 to 70 px, big number 28 to 22 px).
5. Tabs: outlined segmented control, 52 px high, icon over label, separators, no overlap at 390 px.
6. Range face picker keeps a small drawn picture of each face.
7. A very small shadow (0 1px 2px, 16% black) on chips, tabs, tiles, icon buttons, quiet buttons.
8. Gear icon replaced by a real cog (Lucide, ISC licence).

### Libraries for the bottom bar (checked 2026-12-07, all free for commercial use)

| Option | Licence | Fit |
|---|---|---|
| Hand-built dock with anime.js (already installed) or a CSS transform | MIT | Recommended. No new code from outside; the pill slide is one transform |
| Motion 15.0.1 (`motion/react`, layoutId) | MIT | Smoothest shared-element slide; about 5 kB with LazyMotion, 34 kB full. Only if the hand-built slide feels stiff |
| useLayouts "Bottom Menu" / "Discrete Tabs" | MIT, copy the file | Tailwind plus Motion, and the app uses neither, so it would need rewriting. Useful as a reference only |
| Ariakit | MIT, installed | Not for the bar (it navigates, it is not a tab panel); used for the More menu and sheets |
