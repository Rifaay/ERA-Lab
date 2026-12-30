# ERA Lab code map and gaps

Written 2026-12-02 from reading the code. graphify is not installed on this PC and the code-review-graph build timed out, so this map is by hand. Files are grouped here, not moved.

## Sections (all under `src/` unless said)

| Section | What it does | Files | Tests |
|---|---|---|---|
| Shell and entry | Start-up, which app opens, navigation | `main.jsx`, `Root.jsx`, `App.jsx`, `ArcherApp.jsx`, `Welcome.jsx`, `ui.js`, `context.js`, `ArcherSelect.jsx`, `Logo.jsx`, `icons.jsx`, `Help.jsx`, `SwipeRow.jsx` | none |
| Data on the device | Records, backup, restore | `storage.js`, `clipStore.js` | `storage.test.js` |
| Account, cloud, security | Sign-in, sync, PIN lock, error log | `sync.js`, `lock.js`, `DeviceLock.jsx`, `errors.js`, `legal.js`, `qr.js`, `screens/Account.jsx`, `screens/Settings.jsx`, `screens/Legal.jsx` | `sync.test.js`, `lock.test.js` |
| Archers' phones and live | Invites, uploads, live board, notifications | `archer.js`, `push.js`, `screens/Live.jsx`, `screens/Notifications.jsx`, `EndVideo.jsx` | `archer.test.js` |
| Range | Plotting, ends, scorecard | `range.js`, `screens/Range.jsx`, `screens/Scorecard.jsx`, `scorecardFile.js`, `EndStrip.jsx`, `Recorder.jsx`, `QuickTag.jsx` | `range.test.js` |
| Planning | Season plans, calendar, exercises, goals, PDF | `plan.js`, `planPdf.js`, `pdfFonts.js`, `goals.js`, `screens/Plans.jsx`, `screens/PeriodizationPlanner.jsx`, `screens/SeasonCalendar.jsx`, `screens/Exercises.jsx`, `screens/GoalsTracker.jsx`, `screens/ArcherPlan.jsx` | `plan`, `planPdf`, `goals` |
| Archers and progress | Home, roster, profile, sessions, rubric, stats, report, readiness | `insights.js`, `stats.js`, `readiness.js`, `report.js`, `findingText.js`, `screens/CoachDashboard.jsx`, `Roster.jsx`, `Archer.jsx`, `AthleteProfile.jsx`, `SessionLogger.jsx`, `RubricAssessment.jsx`, `Stats.jsx`, `Report.jsx`, `ReportDoc.jsx`, `ArcherResults.jsx` | `insights`, `stats`, `readiness`, `report` |
| Video review | Clips, shot phases, body tracking | `clips.js`, `review.js`, `review/`, `screens/Clips.jsx`, `screens/Review.jsx` | `clips`, `review`, `review/*` |
| Language and look | Strings, Arabic digits, styles | `i18n.js`, `digits.js`, `*.css` | `digits.test.js` |
| Server | Database rules, notifications | `supabase/migrations/`, `supabase/functions/notify/`, `supabase/functions/relay/` (online sessions) | `rls.test.js`, `notify.test.js`, `relay.test.js` |
| Build and offline | Build, offline helper, publishing | `vite.config.js`, `scripts/`, `public/sw.js`, `.github/workflows/` | none |

## Gaps

### Fixed on 2026-12-02
- Sync treated a record the cloud returned with reordered fields as a change. It rewrote the record, recorded false conflicts on later edits and redrew the open screen, closing planner sheets.
- A lost finger lift or a resting thumb turned a plotting swipe into a zoom.
- The phone's Back gesture left the whole planner instead of closing the open sheet or view.

### Open, from the audit (most serious first)
1. "Delete cloud copy" makes other signed-in devices delete their local records.
2. A corrupt list on one device is synced as deletions.
3. A second coach on the same device uploads the first coach's records.
4. Two sessions in one minute get the same id and can block an archer's uploads.
5. "Sign out everywhere" reports success when offline.
6. An archer corrected to under 18 stays linked.
7. A password alone can subscribe to a coach's notifications.
8. A new archer's first week scores 0 on training load.
9. World Archery age categories look wrong (confirm against the rulebook).
10. Two token renewals can run at once.
11. "Score dropped" compares different distances.
12. Almost every save downloads the whole cloud copy.
13. The Live board refetches up to 60 full sessions every 5 seconds.
14. A sync can still erase a half-filled session, rubric or profile form (the planner is fixed).
15. No time limit on loading over weak signal.
16. No cap on records per account.

### Test gaps
No tests for the app shells, the screens, `sw.js` or account switching on one device.

### Not read
`src/review/`, the goals, report and stats screens, `plan.js`, parts of `Range.jsx`, the translations.
