# ERA Lab: UI/UX review, 2026-12-05

Sources: ui-ux-pro-max database (accessibility, touch, navigation, empty states), the Hallmark baseline in
`.hallmark/`, the ariakit and ux_movement videos, and screens measured in the browser at 390 and 1280 wide.
Your brand (DESIGN.md) wins over generic advice. Do not `git add docs/`.

## What is wrong, most felt first

| # | Where | Problem | Change |
|---|---|---|---|
| 1 | Archer → Sessions | A nine-field form fills the screen; the sessions you came to see are below it | History first; "Log a session" button opens the form in a sheet |
| 2 | Archer → Sessions rows | Up to six badges and five controls per row | One tap opens the summary; PDF, file, video and delete in a "More" menu |
| 3 | Archer pages | Back button, then tabs, then sometimes a second back row | One header: back, archer name, tabs |
| 4 | Video, Sessions, Results | Delete hides behind a swipe, explained by a sentence | Visible delete in the "More" menu; swipe stays; drop the sentences |
| 5 | Clips, Live, Plans | Paragraphs explain the screen before it can be used | See the text list below |
| 6 | Home | Figures with no comparison | Each figure says against last week |
| 7 | Tabs (clips filter, periods) | Wrap onto two lines on phones, mostly in Arabic | One scrolling row with faded edges |
| 8 | Plan | The densest screen; 36 long strings | Own pass after the rest; not measured in detail here |
| 9 | Accessibility | Red score cells 4.0:1; no focus ring in the video labeller; some controls under 44 px | Darker red text pairing, focus rings, 44 px |

## Explainer text: 168 English strings of 70 characters or more

| Decision | Strings |
|---|---|
| Cut | `clips.lead`, `range.fileNote`, `range.pdfNote`, the "swipe to delete" lines (once delete is visible) |
| Shorten to one line | `clips.importHint`, `clips.resultHint`, `clips.riskHint`, `live.how`, `live.quietSub`, `live.ownPhone`, `live.inviteIntro`, `rp.saveHint` |
| Move behind "?" (Help already exists) | `stats.pointsNote`, `stats.groupNote`, `clips.suggestEnd`, `clips.space`, `settings.backupNote` |
| Keep | confirmations before deleting or unlinking, the under-18 rule (`live.minor`), privacy of video (`clips.privacy`) |

Not reviewed line by line: planner (36), sync (21), tuning (15), goals (13), welcome (10), lab (10).

## Navigation

- Keep the five bottom stages. They fit a phone and the Back button already works with them.
- Computer: keep the side rail; give Home, archer page and Plan two columns (the session summary already has them).
- Every list opens its item on tap; actions live in one "More" menu per row.

## Outside libraries

The published app refuses style sheets added while it runs, and the offline file carries everything inside it.
That rules out CSS-in-JS kits, and anything that writes its own style tag.

| Library | Licence | Use | Verdict |
|---|---|---|---|
| `@ariakit/react` 0.4.44 | MIT | Menu, tabs, dialog, with keyboard and screen reader support, unstyled | Recommended: only what 2, 3, 4 and 7 need |
| `@base-ui/react` 1.9.0 | MIT | The same | Fallback |
| `@radix-ui/react-dropdown-menu` | MIT | Menu only | Not preferred: believed to add its own style tag for modal menus |
| `lucide-react` | ISC | Icons | Not needed: the app has its own set |

Not yet verified: size added to the app, and behaviour under the published security policy. Both are checked in the
built app before anything is kept.

## Found while building Phase 2

- "Save as PDF" has never worked in the single offline file (`ERA-Lab-offline.html`): its policy refuses the two PDF
  code files, and the planner's PDF the same way. The published app is not affected.

## Proposed order (Phase 4)

1. Add Ariakit; session list: history first, row menu (1, 2, 4).
2. Archer header and tabs, scrolling tab rows (3, 7).
3. Explainer text (5).
4. Home comparisons and desktop columns (6).
5. Accessibility fixes (9), then re-run Hallmark against its baseline.
