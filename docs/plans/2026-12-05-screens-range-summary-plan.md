# Screens, range, session overview and visibility: plan

Status: draft for approval. Nothing is built. Written 2026-12-05.
Do not `git add docs/`: the repository is public.

## What I checked

- Instagram: `@ariakitjs` and `@ux_movement` grids, captions and cover frames of selected posts. I did not watch the reels through.
- Facebook video (33 s, a search-visibility checklist): read frame by frame.
- App, with invented archers, at phone and desktop size: range setup, plotting, clips, scorecard PDF and web file (English and Arabic), archer report print.
- Hallmark: loaded; its scripts were not run, because they write files into the project and expect a clean tree.

## Phase 0: ship what is waiting

1. Commit and push the audit fixes and bare shaft rounds (about 30 files, not live yet). Goes live on push.
2. Run migration 0014 in the SQL Editor.
3. Sign-out after time away: 12 hours (confirmed). Only `AWAY_MS` and its test change. The PIN changes in the old step 1 plan stay unbuilt.

## Phase 1: range and plotting (items 3, 4, 6)

### Item 3: remove the coach's redundant plot control

See question 1. Proposed: remove the "Plot for someone else" button and its string `live.someoneElse`; the screen for an archer who shoots on their own phone keeps "Watch live". Nothing else is deleted unless grep shows it has no other caller.

### Item 4: "Record a shot" asks who is being filmed

- Today it jumps to Range, "Who's shooting?". The recorder is mounted only inside Range.
- New: a sheet on the Video screen listing the coach's archers (planned today first) plus "Free (not on the roster)". Picking one opens the recorder there. Range keeps its own record button.
- A free clip: empty archer id, name "Free" in the file name. Check: its review record never syncs (it may show a child), it shows under "Everyone" and a new "Free" filter, it can be assigned to an archer later, deleting an archer leaves it, import still needs an archer.

### Item 6: setup and plotting

Measured today: on a 390 x 844 phone the target runs under the bottom bar and "Start session" is below the fold; at 1280 x 800 about half the target is off screen.

- Target: on a phone, end strip, whole face, Miss and Undo visible without scrolling, with room above the face for the loupe.
- Feel, notes, focus, routine, video link: folded under one "Details" control, opened after an arrow or end.
- Setup: distance, face (drawn as small faces), arrows per end and type as four compact rows; "Same as last time" summary; Start fixed above the bottom bar.
- Desktop: two columns, face left, ends and details right.
- Plotting stays unanimated. Bare shaft rounds keep working in both layouts.

## Phase 2: one session overview (items 5, 7)

One component, used on screen and for the PDF, opened from: the done step, the session list, the archer's Results, the Live board's finished cards, the archer's page.

Order, following the attached picture:
1. Total / out of, average per arrow, best end, tens, X.
2. Name, date, start, duration, end.
3. Fold: ends, arrows, arrows per end, average per end.
4. Shot map with end filter.
5. Ends with arrow values in target colours, first and second half.
6. Debrief: strongest point, main problem, one drill (from `findings()`; the drill text is new and needs the coach's wording).
7. Figures: average, hit rate, share of 9 and better, best run, end spread, misses, group size, distance off centre.
8. Charts: score by end, by arrow position, group size by end, score distribution.
9. Notes.

Existing maths: `scorecard()` (totals, ends, halves, distribution, centre, spread), `periodStats()` on the one session (arrow position, groups), `groupOf()` per end. New: best run, end spread, hit rate. Left out: handicap and the private switch (the app has neither). Bare shaft tests show their rounds instead.

### Item 7: layout of exports (cause found from the phone's PDF)

- Cause: the published app's security policy refuses inline style sheets. The PDF is drawn in a hidden frame that gets its styles inline, so on the live app it prints with no styles at all: serif text stacked down the left, no bars, black dots. The dev server has no such policy, which is why it looked fine there.
- Reproduced in the built app. Tried on the built copy: allowing that one style sheet by its fingerprint is not enough, because the PDF library rewrites the styles in a second copy, which is refused again.
- Fix (not yet proven): scope `scorecard.css` under the sheet, ship it in the app's own stylesheet, and draw the sheet off screen in the app page, with a fixed A4 layout that does not depend on the phone's width. The security policy stays as it is.
- Check: make the PDF from the built app, English and Arabic, at phone width. Also the single-file offline copy.
- Also reproduced: Arabic headings break into separate letters (letter-spacing), and the report's progress chart runs off the left edge.
- Proposed order: this fix first, on its own, before everything else. Phase 2 then replaces the layout with the session overview.

## Phase 3: visibility in search (item 4 of the video list; question 3)

The app tells search engines to stay out (`index.html`, deliberate). Proposed: a separate public page (English and Arabic) that can be found; the app itself stays hidden.

- Do: title, description, one h1, header order, canonical, og:image (a PNG, absolute address), schema markup, sitemap.xml, image alt text and compression, mobile layout, no broken links, HTTPS (already), load speed.
- GitHub Pages limit: `robots.txt` only works at a domain root; this site lives in a sub-folder. A custom domain would fix it.
- Care: the offline helper saves every `./` file a page names, so a missing one breaks offline install.
- Yours, not code: verify Search Console, backlinks. Skipped: URL slugs and internal links beyond the one page.
- Consequence: strangers who find it can sign up on the free project.

## Phase 4: screens and buttons (item 1)

Hallmark restyle of the app screens, keeping routes, wording and data. `DESIGN.md` is a locked system: see question 2.

| Idea (source) | Change |
|---|---|
| Never hide delete behind a gesture or hover (ariakit) | Visible delete or menu on rows that only swipe today: plans, sessions, clips, results |
| One primary action per row, the rest in a menu (ux_movement) | Session list: open overview; PDF, file, video, delete in a menu |
| Each figure answers a question (ux_movement) | Home figures get the question and a comparison: against last week |
| Content has header, body, footer (ux_movement) | Archer, plan and clip cards share one structure |
| Depth shows hierarchy; 60/30/10 colour (ux_movement) | Neutral surface, black structure, blue only for the main action |
| Button padding and icon size follow text height (ariakit) | One button rule for all sizes |
| Nested corners: inner = outer - padding (ariakit) | Radius tokens applied that way |
| Scrollable tabs with faded edges and arrows (ariakit) | Period and filter tabs stop wrapping to two lines |
| Selected tab joins its panel (ariakit) | Archer page switch |

Desktop: wider two-column layouts for Home, archer page, session overview and plan.

## Order and checks

0, 1, 2, then 4, then 3. Each phase: failing test first for logic, browser check at phone and desktop, English and Arabic, then ask before pushing.

## Questions

1. Item 3: remove only the "Plot for someone else" button (proposed), or all plotting by the coach? Removing all leaves under-18 archers and anyone without their own app with typed totals only: no plots, groups, bare shaft test or clip-to-arrow links.
2. Hallmark's rules forbid capital-letter labels and " · " separators; your brand system requires uppercase Barlow buttons and the app uses " · " throughout. Proposed: your brand wins, Hallmark's other rules apply.
3. Search: a separate public page while the app stays hidden (proposed), the app itself findable, or skip?
