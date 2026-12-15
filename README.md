# HabitQuest

HabitQuest is a dark-mode RPG habit tracker built with Next.js App Router, TypeScript, Tailwind CSS, Zustand, Framer Motion, Recharts, PostgreSQL, and email/password auth.

## Run locally

```bash
npm install
npm run dev
```

`next dev` loads [`.env.local`](.env.local) (gitignored). Copy from [`.env.example`](.env.example) if you don’t have one yet.

Open `http://localhost:3000`.

## Environment

| File | When loaded | Commit? |
|------|-------------|---------|
| `.env.local` | always (overrides) | no |
| `.env.production` | `next build` / `next start` | no — create from example |
| `.env.production.example` | template only | yes |
| `.env.example` | template only | yes |

Variables:

- `AUTH_SECRET` — session signing secret (required in production, 32+ chars recommended)
- `DATABASE_URL` — PostgreSQL URL (local default: `postgresql://postgres@127.0.0.1:5432/habitquest`). TLS certificates are verified when the URL uses SSL. Set `DATABASE_SSL_NO_VERIFY=true` only for a local proxy with a private certificate.
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` — Web Push keys (`npx web-push generate-vapid-keys --json`)
- `CRON_SECRET` — protects `/api/cron/reminders` (required in production). Send `Authorization: Bearer <secret>`. A query-string secret is ignored.
- `ADMIN_EMAIL` — that email becomes admin on signup. In production the first account stays a normal user unless this matches or `ADMIN_BOOTSTRAP=true`. Local development still makes the first account an admin.
- `APP_URL` — public origin for password-reset links (defaults to the request origin)
- `RESEND_API_KEY` / `EMAIL_FROM` — Resend mailer for password reset. Without a key, no reset link is emailed and the link is not written to the server log. Resend’s test sender (`onboarding@resend.dev`) can only deliver to the Resend account email until a domain is verified.

Production setup:

```bash
cp .env.production.example .env.production
# edit AUTH_SECRET + DATABASE_URL + VAPID keys + CRON_SECRET, then:
npm run build && npm start
```

Push reminders:

1. Enable in **Settings → Daily reminder** (grants notification permission + stores a push subscription + timezone).
2. Habits with a time get a push during that local hour while they are still due. Habits without a time get a **6:00 AM** digest.
3. Host must run HTTPS (or localhost for dev).
4. Local smoke test: `curl http://localhost:3000/api/cron/reminders`

**Vercel Cron (Hobby-safe)**

`vercel.json` registers **24 daily crons** (one per UTC hour: `0 0` … `0 23`). Hobby forbids a single `0 * * * *` expression, but 24 once-per-day jobs give the same coverage. Each run notifies users whose local cue hour (or digest hour, for habits without a time) matches. Each slot sends at most once per local day. Same-hour cues batch into one notification.

Hobby timing can drift up to ~59 minutes within that UTC hour.

```bash
npm test
```

Runs focused Node test-runner checks (via `tsx`) for recurrence, challenges, completion cleanup, and reminders.

## Stack

- Next.js App Router
- TypeScript
- Tailwind CSS v4
- Zustand (optimistic client cache)
- Framer Motion / Recharts
- PostgreSQL (`habitquest` database) for accounts + cloud saves
- Signed-in progress is cloud-only (no localStorage write while authenticated)

## Routes

- `/` dashboard
- `/habits` all-habits management
- `/shop` cosmetic shop and inventory
- `/achievements` achievement ledger
- `/settings` account sync, profile, reminders, export/import/reset

## Auth & sync

1. HabitQuest can be used as a guest on this device, or behind email/password auth. Guest progress gathers into a new account on sign-up.
2. Users have roles: `user` (default) or `admin` (`ADMIN_EMAIL`, local first signup, or `ADMIN_BOOTSTRAP=true`).
3. Catalogs (shop, achievements, challenges, quests, unlocks, season rewards) live in PostgreSQL `catalog_*` tables and are editable at `/admin`.
4. Player progress stays in normalized per-user tables; catalogs merge in on load.
5. Sign out flushes cloud sync and returns you to the auth gate.

Server Actions:

- `src/app/actions/auth.ts` — sign up / sign in / sign out / session
- `src/app/actions/habitquest-sync.ts` — validate / pull / push / auth boot sync

## Project structure

```text
src/
  app/
    achievements/page.tsx
    actions/auth.ts
    actions/habitquest-sync.ts
    habits/page.tsx
    reset-password/page.tsx
    settings/page.tsx
    shop/page.tsx
    globals.css
    layout.tsx
    page.tsx
  components/habitquest/
    ...
  hooks/
    use-habitquest-hydration.ts
    use-habitquest-reminders.ts
  lib/
    auth/
    db/
    habitquest/
      cloud-sync.ts
      constants.ts
      reminders.ts
      schema.ts
      seed.ts
      storage.ts
      utils.ts
    ui/
      cn.ts
  store/
    habitquest-store.ts
  types/
    habitquest.ts
```

## Persistence model

- Guest extract uses `localStorage` key `habitquest::save` once, then deletes it.
- Signed-in cloud: normalized PostgreSQL tables (`habits`, `habit_completions`, `user_progress`, `wallets`, …).
- Legacy JSON blobs in `habitquest_saves` are migrated into rows on first pull, then removed.
- Zustand hydrates on the client after mount, then pulls cloud data when a session cookie exists.
- Settings still supports JSON export/import/reset for manual backups.

## Core gamification rules

- Daily login: `+1` coin once per day
- Perfect day reward: `+2` coins only if all habits due today are completed and at least `3` due habits were completed
- Habit EXP:
  - Easy: `10`
  - Medium: `25`
  - Hard: `50`
- Level requirement: `level * 100`
- Weekly habits are weekday-based (chosen weekday), not “every 7 days from creation”
- `streak-days` challenges measure consecutive completion days inside the challenge window
- Repeat challenge bonus when the exclusive title is already owned: weekly 6 coins, monthly 15 coins, for both a manual claim and an automatic rollover
- Auth rate limits live in `auth_rate_buckets` and are shared by every app process. `npm run typecheck` runs the TypeScript checker without emitting files.
- Pausing or archiving a habit removes it from Today and reminders. It does not grant finishes, and it does not protect the calendar streak
- A schedule change is recorded from that day forward. Days with no recorded schedule stay unknown and are not counted as missed
- Habit mastery is separate from character level. Full finish `10` MXP, minimum finish `5` MXP, derived from completion records (`full * 10 + minimum * 5`). Older records without `minimum: true` count as full finishes. Undo removes that MXP. Difficulty, critical hits, combos, coins, season XP, and streak freezes do not change it
- Mastery level `L` requires `(L - 1) * (L + 18)` cumulative MXP. Leaving level `L` costs `2 * L + 18`. v0.19.0 used `10 * L * (L - 1)` and `20 * L`; lifetime MXP was not rewritten. Ranks stay at the same levels: Novice 1 (0), Apprentice 5 (92), Adept 10 (252), Expert 20 (722), Master 30 (1,392), Grandmaster 50 (3,332), Legend 75 (6,882). A perfect daily habit reaches those ranks in about 0, 10, 26, 73, 140, 334, and 689 full finishes. Legend is the top name; levels continue. Mastery level is accumulated practice. Consistency is adherence to the chosen schedule
- A habit can track a quantity, a count, or a duration instead of a check. Progress is stored per day and does not pay a reward. A finish is confirmed when the minimum or full target is met, and it pays the same reward as a simple habit of that difficulty. Upgrading a minimum finish to a full finish the same day pays only the difference. Schema revision is 18. Guest saves are version 4. A timer keeps the timezone where it started. A progress retry older than the recent list is ignored, and a delayed change that is still inside that list is kept. A signed-in save records one occurrence timezone. The next day opens at midnight in that zone. A supplied timezone cannot open tomorrow early or reopen a recorded day.
- Personal challenges are separate from official weekly and monthly challenges. Official challenges still pay their rewards. A personal challenge derives progress from completions and measured day progress, stores no second live counter, and pays nothing. The Personal tab leads with current goals. Creation is a guided flow. Schema revision 18 adds `personal_challenges`. Five challenges can be open. A challenge lasts 1–90 days and can start today or up to 90 days ahead. Quantity and counter goals use one habit and that habit's unit. Duration is seconds. Consistency needs 5 eligible days, and success compares the exact ratio rather than the rounded percent. A streak counts the best eligible run inside the challenge. The result freezes after the end date. A saved timer recovery does not change a frozen result. Guest and account saves share the same rules. A full save keeps account challenges that the payload does not include, and it cannot raise a revision, lock a new target, or invent a settled result on an existing account. `npm run test:e2e` runs isolated browser checks with the installed Chrome channel and does not touch existing browser profiles.
- An individual habit streak counts consecutive scheduled finishes. Missed scheduled days break it. Paused, archived, and unscheduled days are skipped. Unknown schedule days stop a verified streak. Today stays open until the day ends. It is not the calendar streak
- Consistency is scheduled finishes / (finishes + misses). Windows include today: last 30 local dates (`today` through `today - 29`) and last 90 (`today` through `today - 89`). All history starts at the habit's creation date. An unfinished today is left out. No eligible days shows an insufficient-history state, not 0% or 100%

## What's new

User-facing release notes live in `src/lib/habitquest/changelog.ts`. Put a new entry at the top. Write what people can do now, and only include changes that have already shipped. A date is optional.

## Known gaps at the v0.20.1 checkpoint

These are outstanding technical debt. They are not completed verification.

Browser click-throughs were not run. The repo has no Playwright or Puppeteer runner, and none was added. `http://127.0.0.1:3001` already held the Wayfarer guest save behind the welcome dialog. `http://localhost:3001` already held a separate Guest save. Those saves were left in place. Still unclicked:

- Create a counter habit, reject a non-integer, increment, decrement, enter progress directly, record a minimum and a full finish, refresh, and confirm the signed-in save.
- Pause and archive while a timer is open, including the message the player sees, then save or cancel and retry with the measured history still there.
- Start a timer on an isolated guest save, create a disposable account through the existing handoff, keep the session, original date, timezone, and elapsed time, stop once, refresh, and confirm a second stop does not add the duration again.
- Two browser contexts signed in as the same disposable user: concurrent increments, a recoverable sequence conflict, refresh, concurrent timer operations, and the conflict message. Real-time sync is not part of this release.
- Streak-freeze purchase, insufficient funds, a full inventory, and a duplicate purchase, using a disposable fixture only.
- Dialog focus trap, Escape, focus restoration, and nested confirmation.

`BootLoader` in `src/components/habitquest/app-shell.tsx` has a pre-existing hydration mismatch. Next.js reported it on the localhost tab at the boot screen (`app-shell.tsx` `BootLoader`). The server and the first client render can disagree because `authChecked`, guest play, and `hydrated` settle in the client store after mount. This checkpoint did not change that branch or add `suppressHydrationWarning`.

v0.21.0 did not click through Personal Challenges in the browser. The same two saves were left in place, and opening Rewards → Personal on a signed-in session would write the occurrence timezone and settle challenges. Create, progress, refresh, cancel, history, guest handoff, and the 390px and 320px layouts still need a disposable profile.

## Future hardening

- Split `habitquest_saves` JSON into the normalized SQL tables in `src/lib/habitquest/schema.ts`
- Point `DATABASE_URL` at hosted Postgres (Neon / Railway / etc.) for production
- Import schema + catalog seed with `scripts/habitquest-pgadmin-postgres.sql` (pgAdmin) if needed
- Replace email/password with OAuth if needed
- Add a service worker for true push reminders
