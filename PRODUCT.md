# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Coaches** are the primary users. One archery coach runs their own athletes: plans training, records range sessions, assesses technique, tracks progress and writes reports. Confirmed by the owner, 2026-11-12.
- **Archers** (adults only) can have their own app, joined with the coach's invite code, link or QR code. It is limited to their own range sessions (plotted arrows go to the coach live), their results, the season plan the coach sends them, the coach's quick notes and their notifications. Archers under 18, or with no birth date, can't be invited and nothing of theirs leaves the coach's device.

## Product Purpose

ERA Lab is the app; ERA stands for Egyptian Recurve Archery. It applies RACM (Rifaay Archery Coaching Methodology), a structured, data-driven coaching method for recurve and barebow archery. The app is the method's working tool: it follows the coaching cycle from plan to range to assessment to progress to report, so a coach can see who needs attention and whether each athlete is improving. Success is a coach running real sessions from it instead of paper and separate tools.

## Positioning

It carries one coach's own methodology end to end: four stages (Beginner, Builder, Performer, Elite) gated by benchmarks and a 1 to 5 rubric, undulating periodization with a Ramadan protocol, and arrow-by-arrow range records that feed assessment and reports. It is bilingual Arabic and English for the Egyptian and Arab context. Scoring-only apps do not hold the method.

## Operating Context

- **Mostly on a phone**, at an outdoor range: standing, between ends, often in direct sun, one hand free.
- **Also on a desktop**, for the more advanced work: planning, reports and video review.
- Sessions are shot in ends of 3 to 6 arrows at 18 to 90 m on 122, 80 or 40 cm target faces.
- The device is the working copy and the app runs offline. An optional cloud copy (Supabase, EU region, free plan) keeps a coach's devices in step and carries archers' live sessions, shared plans, notes and notifications. Signing in is email and password plus an authenticator code for coaches; archers use email and password. Sign-in emails carry codes only and go through the owner's Gmail.
- Opened three ways: hosted web app at https://rifaay.github.io/ERA-Lab/ (installable, offline), one self-contained file, or locally on the PC.

## Capabilities and Constraints

- Coach's app, five stages: Home (who needs you, archer screen, profile, settings), Plan (season planner as year, months and days; goals; exercises), Video in the centre (clips, full analysis; coach only), Range (live scores of linked archers, plotting), Progress (stats, report, rubric, sessions).
- Archer's app, four tabs: Range (plotting first), Plan (the plan the coach sent), Results, Me (coach link, notifications, account).
- Video: records or imports clips, marks eight shot phases, fault tags and body points (on-device pose tracking), zoom without loss, drawing tools, links a clip to its end or arrow, saves labels next to the clip and a short record in the app.
- Range: one press-slide-lift on the target records an arrow with position, score and time; ends roll over; miss, score-only keypad, undo, move. The coach can watch, send a quick note, and end or remove a session.
- Notifications (web push; on iPhone only from the Home Screen app): coach hears when an archer joins, starts and finishes; archer gets a new season plan and a 07:00 reminder on planned days. Each kind can be turned off per phone.
- Season plan exports as an interactive PDF; reports and scorecards save as PDF.
- English and Arabic, with right-to-left layout.
- React 19 with Vite; React Aria components with Tailwind utilities on the redesigned screens, Mantine charts, and one main legacy stylesheet. A strict content security policy allows network calls only to Google Fonts and the project's own Supabase.
- Terms in use: end, arrow, face, stage (S1 to S4), rubric, discipline (recurve RC, barebow BB), WA category.
- Undecided: whether new sign-ups should default to coach or archer (today: coach, chosen on the sign-up form); guardian consent for archers under 18, which keeps their data off the server until settled.

## Brand Commitments

The owner's personal brand design system is binding: "Ahmed Rifaay — Design System" v3, June 2026 (kept outside this repository, with the v2 PDF).

- **Name:** the app is **ERA Lab** (the owner's choice, 2026-11-13). RACM remains the name of the methodology. Stored data keeps its `racm_` keys so existing records still load. Wordmark in the brand system: "AHMED RIFAAY" with "أحمد رفاعي".
- **Colours:** black `#000000`, blue `#0004FF` (primary, interactive), red `#FF0000` (energy, urgency), yellow `#FFFF00` (accent), white `#FFFFFF`; grey scale `#F8F8F8` to `#0D0D0D`; light blue `#6496FF` for dark grounds; success `#00E676`.
- **Colour rules:** yellow only on black or very dark grounds, as a spotlight and never a stage; never blue and red together; white on red only for large bold text; one blue primary action per section.
- **Type:** Barlow Condensed (display, uppercase for interactive components), Inter (body and UI), Noto Kufi Arabic (Arabic). The system says never to substitute them.
- **Spacing:** 8 px base, multiples of 4. Radius: 4 inputs, 8 buttons and cards, 12 panels, 16 modals, pill for badges only.
- **Icons:** stroke only, 1.5 px, never filled; the system ships twelve custom archery icons and names Lucide for interface icons.
- **Logo:** the Egyptian Recurve Archery (ERA) mark, a red archer drawing a bow, supplied by the owner as a vector file on 2026-11-13. Three lockups exist: mark with wordmark, mark with the black ERA square, and a vertical badge. The app uses the mark alone, colours unchanged (`src/Logo.jsx`, `public/favicon.svg`). The wordmark is set in a display face ("Mythology Of Egypt") that is not embedded in the file, so it is not used in the app.

## Evidence on Hand

- Real method documents: `..\docs\plans\2026-06-08-RACM-design.md`, `RACM-curriculum.md`, `RACM-benchmarks.md`.
- Real footage and session records exist outside this repository (never shown in the app's own chrome).
- No testimonials, customer logos, pricing or benchmarks against other apps exist. Do not invent any.
- Athlete names are personal data about minors: never use real names in code, tests, screenshots or sample data.

## Product Principles

1. The coach's question comes first: who needs me this week, and are they improving?
2. One action records one thing. Range entry must not take attention away from the athlete.
3. Readable where it is used: outdoors, in sun, on a phone, in either language.
4. Data stays with the coach. Nothing leaves the device unless the coach turns on the cloud copy, and never a minor's.
5. The method is the product. Screens follow the coaching cycle, not a list of features.

## Accessibility & Inclusion

- Arabic and English with correct right-to-left layout.
- Readable in direct sunlight; touch targets large enough for use while standing.
- Text contrast at least 4.5:1 and control boundaries at least 3:1 (the brand system's own compatibility matrix already bans its failing pairs).
- Keyboard reachable on desktop; state never shown by colour alone.
