# Scoring screen, live chat, easier coach–archer link: plan

Screenshots (375×812, fake archer): `range-empty.png`, `range-live.png`, `range-live-1.png`, `range-live-2.png`.
Not captured: the Live board (coach watching a linked archer). It needs a signed-in cloud session.

## A. Scoring screen (Range, step 2)

What the screenshots show
1. One end takes four screens of scrolling: end strip, instructions, target, Miss/Undo/Score only, then a second full-size target ("Your pattern so far"), then Record shot, then the Details fold, then Finish and Discard.
2. The target is where the thumb is, but Undo, Miss and Record shot are 300px lower, below a map the coach doesn't need mid-end.
3. The "Double tap ignored" toast sits on top of the buttons.
4. Finish (blue) and Discard (red outline) are stacked with the same width. One slip loses a session.
5. The dock stays at the bottom through the whole session.

Proposed layout (one screen, no scroll during an end)
- Top bar, 48px: back, archer name, End 2 of 10, running total.
- End strip: arrow chips for the current end, tap one to correct it. One line, not a black card.
- Target fills the width. First-arrow hint shown once, then gone.
- Thumb bar at the bottom, 3 actions, 48px high: Undo, Miss, Record. Score only moves into the "⋯" menu.
- "Pattern" and "Details" open as bottom sheets. The pattern sheet is the existing Dispersion view.
- "⋯" menu holds Finish and Discard. Discard asks to confirm and names the archer and arrow count.
- Dock hidden while a session is live. Back asks "Pause or finish?".
- Toast moves above the thumb bar and clears after 1.5s.

Polish rules to hold to (better-ui): the sheet and menu get `overscroll-behavior: contain`; hover styles only under `@media (hover: hover)`; icons use `currentColor` and match text weight; nested radii equal inner radius plus padding. Touch targets 44px or more, directions mirrored in RTL.

Files: `src/screens/Range.jsx` (plot step, about lines 200 to 541), `src/index.css`, `src/i18n.js` (EN and AR). Logic in `src/range.js` is untouched, so `range.test.js` stays valid.

## B. Live chat (replaces the one-way note box)

Today: `NoteBox` in `Live.jsx` sends a 200-character note to table `coach_notes` (0008). The archer sees a label for 20 seconds. Notes are kept 2 days.

Wanted: a two-way chat for the length of a session that stores nothing and ends with the session.

Recommended: Supabase Realtime Broadcast on a private channel per session.
- Messages go socket to socket and are never written to a table. They live in component state and vanish on Finish, leaving the screen or closing the app.
- Access is limited by a policy on `realtime.messages`: only the coach and the archer linked to that session can join.
- UI: coach gets a chat sheet on the archer's live card, with a badge and the preset chips kept as one-tap replies. The archer gets the same sheet from the Range tab, replacing the 20-second label.
- Limits: 300 characters, a few messages a second at most, 100 messages kept on screen.
- Cost: the app uses plain `fetch` today, so this adds a WebSocket client. The choices are `@supabase/realtime-js` or a small hand-written client. Offline messages are lost by design. Needs Realtime enabled on the project.
- Not testable with the existing PGlite policy tests, so add a manual two-phone check.
- `coach_notes` and `send_note` then go unused. Remove them in a later migration.

Alternative: a table with rows deleted at session end. It works over the existing REST calls but stores messages until then, which breaks "saves nothing".

## C. Linking without codes and waiting

Today: coach adds an archer profile, creates an invite code, shares it, the archer installs, signs up and types the code. Under 18 cannot be invited (`canInvite`).

Already in the working tree, not yet committed or applied: `0015_usernames.sql`, `people.js`, `People.jsx`. They add usernames, search by prefix, and request then accept. This plan builds on them and does not duplicate them.

Target flow
1. The archer signs up and picks a username (the prompt exists).
2. The coach: Archers, Add, type the username, tap the result. This makes the profile and sends the request in one step. `request_link` already takes `athlete_name`.
3. The archer opens the app and sees "Coach X wants to link. Accept?" (the push notification route exists). One tap and they're linked.
4. Fallback stays: the invite link or QR for someone who hasn't signed up yet. Opening it should link on sign-up with no code typing.

Still to decide: the under-18 rule, and whether a coach can invite by phone or WhatsApp alone.

## Order and prerequisites
1. Apply 0014 first (still pending), then 0015 after review.
2. C: finish and polish what is in the tree.
3. A: UI only, no backend, can start straight away.
4. B: after the transport decision.

Not verified: the Live board layout, the Arabic version of the proposed scoring screen, and anything on a real phone.
