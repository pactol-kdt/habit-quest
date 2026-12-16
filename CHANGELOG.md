# Changelog

## Unreleased

## 0.21.2 - December 16, 2026 - Overall UX and design

### Changed
- The app uses one quieter surface, border, and accent language. Purchased themes still recolor the shell.
- Goals is a primary destination for personal challenges. Rewards keeps the official week and season. Friends, inventory, and the rest of You stay reachable. Old links still open the same pages.
- Page headers, cards, tabs, fields, and status labels follow the same pattern. Personal challenge creation is unchanged.
- Today keeps the measured tracking actions. The daily count and progress are easier to see before the habit list.
- Habits is the roster. Mastery, the shop, inventory, pets, quests, achievements, friends, and settings use clearer states and the same layout.
- On a phone, the header shows your character, level, coins, and Shop. The bottom bar is Today, Habits, Goals, Rewards, and You. Touch targets stay at least 44px on the main controls.
- Count and amount habits still show one quick add and Finish. Adjust is in the habit menu, with Details, and it opens in a dialog. Timers, Undo finish, and the nonblocking celebration stay as they were.
- Creating an account still works when the app is opened at 127.0.0.1.

## 0.21.1 - December 15, 2026 - Personal challenge experience

### Changed
- Personal challenges lead with the goals you are pursuing. Creation is a short guided flow instead of a form above the list.
- Goals are phrased as completing a habit, reaching a measured total, building a streak, improving consistency, or combining habits. The eight scoring types are unchanged.
- The target step uses quick choices, a duration, and a suggested pace. The pace does not change the habit's ordinary target.
- Scheduled challenges can be edited before they start. Active goals stay locked, with the reason shown on the challenge. Cancelling asks for confirmation.
- Reaching a goal shows a short success note once. It still pays nothing. The final result is saved when the period ends.
- `npm run test:e2e` runs isolated Playwright checks against a local app and does not use existing browser profiles.

## 0.21.0 - December 15, 2026 - Personal challenges

### Added
- Personal challenges sit beside official weekly and monthly challenges on Rewards. They are optional. Today is unchanged.
- Challenge types: completion count, full-finish count, quantity, counter, duration, a group of habits, consistency, and a personal streak.
- Templates prefill a goal. They do not create habits.
- Informational labels only: a template name, First Personal Challenge, and Challenge Veteran on the fifth settled success. No character reward.

### Rules
- Progress comes from habit completions and measured day progress. A running timer does not count until its time is saved. The same finish counts once. A minimum-to-full upgrade does not add a second completion, and it does add one full finish.
- A challenge starts today or on a future occurrence date, never on a completed earlier day. Activity already recorded today can count. Inclusive dates: a 7-day challenge that starts December 15 ends December 21.
- Periods use the saved occurrence timezone. The next local day still opens at midnight. Switching timezone cannot create a second copy of the same activity or reopen a settled challenge result.
- Reaching the target is provisional until the end date. Corrections, undos, and downgrades change an open challenge. After the end date the result is frozen. A later historical timer save does not change a frozen result and does not create a rewarded finish.
- The screen changes the name and description. Cancel an open challenge to replace the goal, habits, or dates. Before the start date, an edit can still change those scoring fields. After the start, they stay locked. A settled challenge stays as history.
- Consistency uses the existing schedule rules. Paused, archived, unknown, unscheduled, and future days are not eligible. An unfinished today stays open. Success needs at least 5 eligible days. A consistency challenge is at least 5 days long.
- A streak counts only inside the challenge dates. Finishes before the start do not extend it.
- Quantity and counter challenges use one habit and must match that habit's unit. Duration is stored in seconds. A later unit change keeps earlier matching activity and leaves the new unit out.
- Limits: name 1–80 characters, description up to 300, 1–10 habits (a group needs at least 2), 5 open challenges, duration 1–90 days, start within the next 90 days.
- Guest saves keep challenges without a save-version bump. Signed-in saves use schema revision 18, table `personal_challenges`. Existing rows are left in place. A full save does not delete challenges that exist only on the account.
- Deleting a habit does not delete the challenge. Settled progress and the saved habit name remain. Unsettled progress follows the records that still exist.

## 0.20.1 - December 11, 2026 - Safer measured progress

### Fixed
- A measured progress retry whose operation id has fallen out of the recent list is rejected. A new sequenced change still applies. Replaying an id that is still remembered stays a no-op.
- Duration timers store the IANA timezone where they started and cap elapsed time at that zone's next midnight. A server in another timezone no longer moves the cap. Spring-forward and fall-back are measured from the UTC timestamp, not the wall-clock label.
- Creating or editing a habit while signed in keeps the tracking type, target, minimum, unit, and step. Those fields were dropped before the save was written.
- A signed-in save keeps one occurrence timezone. Today is that zone's calendar date, so the next day opens at local midnight. A different timezone cannot open tomorrow early or reopen a day that is already recorded. Schema revision 17 adds nullable `save_meta.occurrence_time_zone`. Existing rows are left in place.
- A delayed progress operation whose sequence is still inside the recent window is applied once. A second id that reuses a sequence already stored, or an id older than that window, is rejected.
- The Mastery, Calendar, and Details tabs stay on one line. On a narrow screen all three remain visible. The habit dialog keeps its earlier height and type.

## 0.20.0 - December 11, 2026 - Advanced habit tracking

### Added
- Optional tracking on a habit: simple check (the default), quantity, counter, or duration. Quantity is stored as thousandths so decimals stay exact. Counters are whole numbers. Duration is stored in seconds and edited in minutes. Units are free text, with presets such as pages, glasses, and minutes.
- One progress row per habit and local date. Increment, decrement, direct entry, and reset stay on that row. Progress can pass the target. The bar stops at 100% and the amount stays visible.
- A same-day upgrade from a recorded minimum finish to a full finish. It keeps the same completion, pays the difference, and moves mastery from 5 MXP to 10 MXP. Lifetime finish count stays one.
- One duration timer per save. Elapsed time comes from timestamps plus accumulated seconds. Stop writes that time once. A session is capped at the local midnight of the day it started. Time after midnight stays pending until you save it onto that earlier day. Saving it does not grant a finish.
- Save format version 4. Older saves load as simple habits with no progress and no timer. Schema revision 16 adds `habits.tracking_periods`, `habit_day_progress`, and `save_meta.active_timer`.

### Rules
- A measured finish is confirmed separately from progress. The server checks the stored amount. Partial progress, a running timer, and going past the target do not pay character EXP or mastery EXP.
- A target, unit, or tracking-type change starts tomorrow when today already has progress, a finish, or a timer. Otherwise it can start today. Older days keep their own configuration. Custom units are not converted.
- A correction that would invalidate a finish asks first. Undo removes the finish and keeps the measured amount. Progress cannot go below zero.
- Pause and archive are refused while a timer is open. Save or cancel it first. Archived and paused habits keep their history and do not take new progress.

## 0.19.1 - Mastery rebalance

### Changed
- Leaving mastery level L now costs `2 * L + 18` MXP (`20 + 2 * (L - 1)`). Cumulative MXP to reach level L is `(L - 1) * (L + 18)`. v0.19.0 used `20 * L` to leave a level and `10 * L * (L - 1)` cumulative. Rank names still unlock at levels 1, 5, 10, 20, 30, 50, and 75.
- New cumulative MXP at those ranks: Novice 0, Apprentice 92, Adept 252, Expert 722, Master 1,392, Grandmaster 3,332, Legend 6,882. Full finishes required, rounded up: 0, 10, 26, 73, 140, 334, 689. A perfect daily habit reaches Legend in about 689 days. A weekly habit still needs 689 finishes, about 689 weeks, because mastery counts practice rather than elapsed time.
- Habit detail separates lifetime MXP, progress to the next level, and MXP to the next named rank. Legend keeps a level bar and does not invent another rank. Copy states that mastery is accumulated practice and consistency is adherence to the chosen schedule.

### Compatibility
- Lifetime MXP is still `full finishes * 10 + minimum finishes * 5`. Existing totals are not increased to compensate for the old curve. Derived levels rise. Examples checked against the formula: 100 MXP was level 3 and is now 5; 200 was 5 and is now 8; 500 was 7 and is now 15; 900 was 10 and is now 22; 1,000 was 10 and is now 24; 2,000 was 14 and is now 37; 5,000 was 22 and is now 62; 10,000 was 32 and is now 91. Two planning examples (900 → 23 and 10,000 → 92) were one level high and follow the formula instead.
- Character EXP, coins, achievements, pet progress, global streaks, individual streaks, season progress, quests, challenges, schedules, pauses, and archives are unchanged. No retroactive rank celebration was added.

### Database
- No schema change. Schema revision stays 15. `withPgClient` still waits for `ensureDatabase()` before borrowing a client. Migration uses its own connection and does not re-enter `withPgClient`. Concurrent callers share one migration promise, and a failed migration can be retried.

## 0.19.0 - Habit Mastery

### Added
- Each habit has mastery EXP (MXP), a level, and a rank derived from its own finishes. A full finish is 10 MXP. A minimum finish is 5. Difficulty, critical hits, combos, character EXP, coins, challenges, season XP, achievements, comebacks, and streak freezes do not change it.
- Habit detail shows rank progress, the current and best individual streak, lifetime full and minimum finishes, consistency for the last 30 days, the last 90 days, and all recorded history, a month calendar, and informational milestones.
- The Habits list shows a compact rank and level. Today does not.

### Changed
- Individual streaks count consecutive verified scheduled occurrences. Full and minimum finishes both count. Paused, archived, and unscheduled days are skipped. A day with no recorded schedule stops a verified streak, even when a finish exists. Today does not break a streak while the day is still open. Future days are never misses. The calendar streak is unchanged, and streak freezes still protect only that streak.
- Historical full and minimum finishes count toward mastery, including when the original schedule is unknown. A completion without `minimum: true` stays a full finish. Loading a save again does not add mastery. Undo removes that finish's MXP, and doing it again restores the same amount once.
- A finish on an unknown, paused, or archived day stays visible and counts toward lifetime mastery. It does not enter the consistency percentage when that day is excluded.
- Opening a long-lived habit still includes recent finishes in the individual streak. The previous walk kept only the first 800 days from creation.

### Rules
- Cumulative MXP to reach level L is `10 * L * (L - 1)`. The MXP to leave level L is `L * 20`. Level 1 starts at 0. There is no gameplay level cap.
- Ranks, by minimum level and cumulative MXP: Novice 1 / 0, Apprentice 5 / 200, Adept 10 / 900, Expert 20 / 3,800, Master 30 / 8,700, Grandmaster 50 / 24,500, Legend 75 / 55,500. Legend is the highest name. Levels continue.
- Consistency is completed eligible occurrences divided by completed plus missed eligible occurrences. The 30-day window is today and the previous 29 local dates. The 90-day window is today and the previous 89. All history runs from the habit's creation date through today. Every window includes today. An unfinished today is left out of the ratio. A finished today is included. If a window has no eligible recorded occurrences, the UI says there is not enough history instead of showing 0% or 100%.
- Not applied: Grandmaster and Legend are far apart. A later release could move those rank levels without rewriting completion records.

### Database
- No schema change. Schema revision stays 15. Mastery is derived from completion records and schedule history. There is no mastery wallet, no new API, and no new environment variable.

## 0.18.1 - Shared limits

### Fixed
- Sign-in, sign-up, and password reset limits are stored in `auth_rate_buckets`, so they are shared across processes. The window is fixed, not per server memory.
- Updating a habit now requires a row owned by that account. A mismatched id does not report success.
- Pause, archive, and resume update the open list when they save. The list was keeping the previous habit until the next reload.
- Resuming a habit on the same day it was paused closes that pause, so the habit is due again today.
- Lint is clean, and `npm run typecheck` runs `tsc --noEmit`.

### Verified
- A v0.17-shaped habits table gains the lifecycle columns without changing the existing row or the live user, habit, and completion counts.
- Two concurrent freeze purchases and two concurrent challenge claims each succeed once.
- A second schedule edit on the same day replaces that day's period and leaves earlier periods in place.
- A finish recorded before a same-day archive still settles. A same-day pause does not create a finish or a perfect-day reward.
- A newer guest draft keeps pause intervals, archive intervals, and schedule periods when it merges onto an empty cloud account.

## 0.18.0 - Foundation

### Added
- Pause a habit until a chosen date, or until you resume it, from Habits. It leaves Today and reminders while paused. The chosen date is the day it starts again. Pause intervals are stored on the habit.
- Archive a habit from Habits. It leaves Today, future reminders, and the active list, and it can be restored from the Archived filter. Completions, coins, level progress, and pet progress stay.
- Schedule periods record a recurrence from the day it changes. Days before the first recorded period stay unknown. New habits record their schedule from the day they are created.
- Shop shows owned streak freezes, the cap of 2, the 40 coin price, and the last protected day.
- In-memory limits on sign-in, sign-up, and password reset. A cross-site browser mutation to `/api` is rejected. Production does not promote the first signup to admin unless `ADMIN_EMAIL` matches or `ADMIN_BOOTSTRAP=true`.

### Changed
- Repeat challenge bonuses are 6 coins weekly and 15 coins monthly for both a manual claim and an automatic period rollover. Coins already in a wallet are left as they are.
- A rolled challenge period stays claimed, so opening the app again does not pay that period twice.
- Database TLS certificates are verified when SSL is used. `DATABASE_SSL_NO_VERIFY=true` opts out.
- Cron reminders accept only `Authorization: Bearer`. Password reset links are not written to the log. A failed reset email deletes the unused token. Resetting or changing a password ends existing sessions.
- A block hides friend profiles, cheers, and lookup results in both directions.

### Database
- Schema revision 14 adds `habits.archived_at`, `paused_at`, `pause_until`, `pause_intervals`, `archive_intervals`, and `schedule_periods`. Existing rows get empty interval lists. Historical completions are not rewritten.

## 0.17.0 - Tiny Clears and First Habits

### Added
- Habits with a tiny version can finish as a minimum on Today. That day still counts, with less level progress and no bonus roll.
- After some finishes, a private prompt can ask how it felt. Answers stay on that completion. Not now is remembered after a refresh. Friends never see it.
- Week shows a short review of recent habits with a few next steps, such as adding a tiny version or changing a cue.
- First setup asks which example habits to start with: Stretch, Deep work, Strength, Journal, none, or your own. They become ordinary habits afterward.

### Changed
- Today keeps habits first. The week pace line stays quiet until this week's schedule can reach 15 clears, or until progress has already started.
- Habit creation leads with title, schedule, and difficulty. Cue, stack, tiny version, and feeling sit under Make this easier to do.
- A Hard habit's minimum finish still keeps the day. Quests that ask for Hard clears need a full finish.

## 0.16.0 - Kip the Habit Pet

### Added
- A pet on Today and Profile. It starts as an egg and changes form at 1, 10, 30, 100, and 300 habit finishes. You can name it. Undo today takes that finish off the count. A missed day leaves it where it is.

### Changed
- On Today the pet, Kip, stands in the portrait spot and says one random cheer in a chat bubble. The face matches that cheer, and the pet bobs, blinks, and wags. The name stays Kip for everyone. The pet is its own drawing, with no frame around it.
- Friends see the pet on a profile. Activity says when it reaches a new form. Habit names stay hidden.

## 0.15.3 - Friend List and Nudges

### Changed
- Remove asks before a friend leaves your list.
- An incoming request keeps the name and Accept, Decline, and Block on one line. A long name trims.
- Accept and nudge notices show in Activity. The Got it cards are gone.

### Fixed
- A sent nudge stays on that friend after a refresh. Notifying one friend leaves the other bells usable, and the friend stays on the list.
- After someone accepts your request, Friends loads the current list. The sent request is replaced by the new friend.

## 0.15.2 - Activity Clock and Badge

### Changed
- Friends activity opens from a clock icon beside Today. Each event shows how long ago it happened, such as 1hr ago or 2d ago. A badge counts events you have not opened yet.

## 0.15.1 - Inventory Narrow Screen Fix

### Fixed
- Inventory stays inside a narrow screen. The cosmetic tabs scroll inside the card, and the obtain line wraps.

## 0.15.0 - Friend Activity and Cheers

### Added
- Friend request, accept, finish, streak, and cheer notices. Got it clears the banner. Phone push still fires when reminders are on; otherwise the notice stays in the app.
- Blocking someone stops their requests and nudges. Unblock removes the block. It does not add them back as a friend.
- A friend profile shows name, title, streak, and level. Email and habit names stay hidden.
- Friends activity keeps the last 12 events from the past two weeks for current friends: accepts, nudges, finishes, cheers, and streak milestones.
- Streak notices at 7, 14, and 30 days. Reaching that mark again after a break notifies friends again.
- Search by username or UID, then a preview with avatar, name, and title. From there you can open the profile or send a request.
- A cheer answers a friend's habit finish. One tap, once per friend on their local day. The notice says they cheered you on. Habit names stay hidden.
- The habit info button opens every field for that habit. Edit and Delete sit at the bottom. Delete still asks you to confirm.

### Changed
- Friends actions are icons: search, add, accept, decline, cancel, block, unblock, notify, and cheer. Confirmations and Got it stay words.
- Done, Copy, Refresh, Edit, and Delete are icons. Claim, Purchase, Equip, Undo, and sign-in stay words.
- On a phone, a habit's Done check and info button sit on the title row. Long titles trim.
- Leaderboard Refresh sits on the title row.
- Friends shows the last list immediately, then refreshes. The nav badge counts incoming requests on its own.

## 0.14.0 - Friends and Rewards

### Added
- Friends. Each signed-in account has one UID on the profile, with Copy. Add someone by that UID. The Friends page shows how many of today's due habits they have finished, and their streak. Habit names stay hidden.
- A notify button asks a friend to finish today's open habits, once per their local day. Confirm first. If they have not turned on phone alerts, the nudge still shows in the app the next time they open it.
- Incoming friend requests badge the Friends item in the nav and the mobile bar. Guests see a sign-in prompt.

### Changed
- Week and Season are one Rewards item. Week and Season stay as tabs. Old Week and Season links still open the right tab.
- The weekly boss is gone. /boss opens Week. Week is still the 15-habit clear.

## 0.13.0 - Server Settle and Patches

### Added
- Signed-in play settles the day on the server. Opening the app grants daily login, comeback, and missed-day catch-up through POST /api/v1/session/settle, and only the slices that changed come back. Running it again after a grant does nothing.

### Changed
- Done and Undo no longer upload the whole save. The server writes the rows that changed and the app applies that patch. Sign out no longer pushes a full save first.
- Undo is POST /api/v1/habits/uncomplete with the habit and the day in the body. Completing one habit or a batch returns the same kind of patch.
- Guest play still settles on this device. A signed-in open shows the rewards immediately, then the server settle is what sticks. If that call fails, the next refresh tries again.
- The floating coin and EXP pop stays up a little longer before it fades.

### Fixed
- Claiming a reward settles today's clears and unlocks level gates first. A season claim no longer sees yesterday's level and a locked pass when the cloud row has not caught up.

## 0.12.0 - Inventory and Starter Cosmetics

### Changed
- How to play opens as full-screen pages on first launch, and again from Habits. A name is required first, and the pages have to be finished. Inventory stays on the profile icon, not in the You menu.
- A guest run is kept by creating an account. The keep-or-switch choice appears only after sign-in confirms that email already has an account, then that account loads and the guest run is dropped.
- Inventory, opened from the gear on your profile icon, is where you equip cosmetics. Tabs show icons only; the name and how to obtain it appear when one is selected. Owned ones sit first, and locked ones stay shadowed.
- Each slot starts on a starter cosmetic (Traveler, Plain Ring, Wayfarer, Keep). Empty slots fill with that starter, and a slot cannot be taken off.
- Shop only sells. Items you already have say Owned. Exclusive titles and themes are not listed.

## 0.11.0 - Clear Copy and 15 Habits

### Changed
- The morning catch-up says missed days are counted. It no longer says Lock-in, EXP locked, or boss damage.
- Shop warns when today's coins can be taken back by Undo. The undo dialog explains a below-zero balance and offers Undo or Keep it done.
- Daily chrome uses level progress and "N done today" instead of EXP, Crit, and Combo.
- Settings and the reminder prompt list each habit's buzz hour. The habit's time is the nudge; habits with no time stay on the 6:00 AM nudge.
- The tutorial map points at You → Guides.
- The hit-point weekly challenge is gone. Today tracks completing 15 habits this week and claims that reward. Week is the detail.

## 0.10.0 - Shop Nav and Today Claims

### Added
- Buying a cosmetic shows its preview art on the confirm dialog and the purchase celebration.
- Shop is a primary nav destination (desktop + mobile); removed from the You sheet.
- Today can claim the weekly reward inline when ready, and the ready strip says claim here (Details stays optional).

### Changed
- Claim ready badges sit on Week / Season tabs instead of the You menu.
- Undo warns when reclaiming today's coins would leave the wallet negative (Keep Done / Undo anyway).

## 0.9.0 - Quiet RPG and Live Rewards

### Added
- Profile shows a Log out control next to Change password for signed-in users.

### Changed
- A Done grants EXP, week-bar, season XP, combo, and perfect-day coins immediately. Undo today reverses them; opening later still catches up missed days. If those coins were already spent in the Shop, the wallet can go negative.
- Background push fires during each habit's cue hour (batched per hour) while still due. Habits without a time get a fixed 6:00 AM digest. The +14h follow-up is gone.
- Quiet RPG pass (phase 1): Today is the quest — character HUD, due list, one weekly bar. Dashboard dump (analytics, contracts, lock-in banner, streak drawer) is off Home.
- Week holds the weekly bar plus the 15-clear contract. Season holds the track, monthly climb, and quest chapters. Claim links open those pages.
- Nav chrome is Today / Habits / Week / Season / You. Shop sits under You (coins still open Shop).
- Season Pass, weekly challenges, and monthly challenges unlock at level 1 (available on all levels).
- Weekly challenge uses a fixed title (no rotating boss names).
- Weekly challenge: status sits top-left of the progress section; clear reward shows coins/EXP only (no filled-so-far or clear-reward label).
- Plain-language pass on the top five research frictions: tonight's bank (was Preview), create-account CTA (was Save progress), claim-after-lock-in copy, mobile Profile tab discovery, and softer Weekly goal / Season track / Done wording for non-gamers.
- Guides account section now matches guest play.

## 0.8.1 - Password Reset Production Fix

### Fixed
- Password-reset emails no longer 500 on Vercel: logo loads from the public URL when the filesystem/`sharp` path is unavailable, and mail failures are caught instead of crashing the route.

## 0.8.0 - Branded Password Reset

### Added
- Branded password-reset email (Cinzel + Space Grotesk, HabitQuest logo, light/dark via `prefers-color-scheme`).
- Optional `EMAIL_TLS_INSECURE=1` for local Resend sends behind corporate SSL inspection.

### Changed
- Password reset is enabled. Set `RESEND_API_KEY` / `EMAIL_FROM` (and `APP_URL` in production) to email reset links; without a key the URL is logged in the server console.

## 0.7.0 - Profile Page and Streak Integrity

### Added
- Compact current streak in the top bar (flame + count). The HabitQuest title hides below extra-wide screens so the chip has room.
- Dedicated Profile page with activity graph, identity, change password, and lifetime season / boss honor medals.

### Changed
- Settings keeps reminders and About. Account & sync and Backup were removed; activity, display name, honors, and sign out live on Profile.

### Fixed
- Streak no longer drops when a stale cloud save or a deleted habit wipes completion days. Today's clears count toward the streak; EXP still locks in at midnight.
- A streak freeze now bridges a one-day miss even after you clear habits on the day you return, so 10 days + one protected miss + 10 days stays a 21-day streak.

## 0.6.0 - Local Reminder Hours and Claim All

### Added
- Settings reminder time picker (player-local hour); push digest and follow-up use that time instead of a fixed UTC schedule.
- Claim all for ready challenge, quest, season, and boss rewards.
- Shared coin and EXP icons across reward and progress surfaces.

### Changed
- Background push uses 24 Hobby-safe daily crons (one per UTC hour) and matches each user's local reminder hour (+14h follow-up if habits are still due).
- Enabling push no longer resets `reminderTime` to 08:00.
- Clearing several habits in one go syncs through a single batch write.
- Locked achievements show a clearer silhouette treatment instead of plain Locked labels.
- Habit cards no longer force a minimum width that breaks the mobile habits page.

## 0.5.0 - Guest Play and Home Clarity

### Added
- Guest play: try HabitQuest on this device without an account; creating an account gathers local progress.
- Password reset via emailed link (Resend) is implemented but currently disabled.

### Changed
- Home now opens on today's habit board; streak, EXP, lock-in, and reward chrome sit behind Show streak, EXP & rewards.
- Habit cards are title, cue, and Clear, with Edit in a menu and a delete confirmation.
- First-create habit form is trigger + name; extra loop fields sit under Add optional details.
- Reminder copy uses the player's local clock; the notification prompt waits until after the first clear.
- Mobile tabs use icons plus labels; dialogs trap focus and honor reduced motion.
- Create buttons and empty states say Add a habit; stacking language stays in the form and tutorial.
- Combo moved off the Daily habits header into Show streak, EXP & rewards.
- Skip-to-content link; Progress/More sheet buttons no longer claim aria-current="page".

## 0.4.1 - How to Play and Habit Form Clarity

### Added
- Added a replayable how-to-play tutorial for new users (stack, clear, lock-in, daily loop), with replay from Habits.

### Changed
- Rewrote the stack-a-habit modal so the formula is one choice (a cue or another habit), with a live preview.
- Dropped “local” from lock-in and reminder copy (midnight, daily streak, 08:00).
- Clarified that habit trigger time is a cue, not a guaranteed alarm.

## 0.4.0 - Activity Graph and Dual Daily Push

### Added
- Added a habit activity graph on Settings with year selector.

### Changed
- Web Push now fires twice per UTC day: a digest at **00:00 UTC** and a follow-up at **14:00 UTC** if habits are still due (08:00 / 22:00 in UTC+8).

## 0.3.2 - Background Push Reminders

### Added
- Added Web Push reminders (service worker + VAPID + stored subscriptions) so daily alerts can fire when HabitQuest is closed.
- Added `/api/cron/reminders` dispatcher with timezone-aware once-per-day gating.
- Added Settings flow to enable push, send a real push test, and remove the subscription on disable.

### Changed
- Settings copy now describes push + cron instead of tab-only reminders.
- Reminders are fixed at **08:00 local time**; Vercel uses 24 Hobby-safe daily crons (one per UTC hour) and only notifies during that local hour.

## 0.3.1 - Focused Writes, Clarity UX, and Env Setup

### Added
- Added focused shop purchase / equip / unequip server actions with surgical wallet, ownership, and equipped-cosmetics writes.
- Added focused habit create / update / delete server actions with surgical habit and progress clawback writes.
- Added focused settings, onboarding, streak-freeze, and challenge / quest / season / boss claim server actions.
- Added Home claimable-rewards strip and Progress nav badges for ready payouts.
- Added dismissible lock-in tip after the first clear of a session.
- Added `.env.development`, `.env.production.example`, and clearer env docs for local vs production.
- Added regression tests for focused APIs, daily-login merge, and reminder timing.

### Changed
- Clarified the three former “pending” meanings: **Saving…** (sync), **Cleared today** (undoable clear), **Preview** (locks in tonight).
- Aligned coin display to **spendable wallet** everywhere; preview coins stay in Tonight’s lock-in.
- Clarified Daily Rewards (login auto-pays; perfect-day is preview until lock-in).
- Made sync-failure toasts sticky and prioritized over reward spam.
- Simplified onboarding to one welcome → create-habit path.
- Made Settings honest about tab-only reminders and account-backed backup (optional JSON snapshot + test notification).
- Reordered Home so the habit board comes before preview/stats chrome.
- Added Claim buttons on ready season tiers and Saving… states on reward claims.

### Fixed
- Stopped daily login from granting +1 coin on every refresh by merging `dailyRewards`, flushing the claim to MySQL immediately, and guarding duplicate claims in-session.
- Hardened reminders (permission-aware ticking, due-fire on enable).

## 0.3.0 - Accounts, Database Sync, and Progression Systems

### Added
- Added email/password auth with signed sessions, roles (`user` / `admin`), and an auth gate before the app shell.
- Added MySQL persistence for accounts, catalogs, and normalized per-user progress (Drizzle + server actions).
- Added focused habit complete/undo server actions with surgical DB writes instead of always pushing a full save blob.
- Added midnight day-settlement flow so habit EXP, combo, boss, and season progress lock in at day end.
- Added season pass, boss, leaderboard, guides, habits, settings, and admin catalog routes/pages.
- Added mobile bottom navigation, pending-progress UI, settlement recap, onboarding, celebrations, and habit reminders.
- Added theme catalog wiring so equipped themes actually drive app chrome and accent colors.
- Added local draft merge on hydrate so unsynced clears, undos, purchases, and daily-login claims survive refresh races.

### Changed
- Moved signed-in progress to database-backed sync with a durable browser cache for race safety.
- Expanded shop/cosmetics, reward systems, combo handling, and dashboard/mobile layouts around the new progression model.
- Capped visible reward toasts and improved mobile toast placement above the tab bar.

### Fixed
- Fixed stale combo display when `comboDate` was from a prior day.
- Hardened complete/undo against races with pending UI, rollback on failure, and full-save overwrite protection.
- Fixed purchases and habit progress being lost on refresh when only a debounced full save was queued.

## 0.2.1 - Mobile Dashboard and Habit Focus Update

### Added
- Added a `Focus on habits` dashboard mode to prioritize the daily habit board.
- Added stronger visual highlighting for the habit section when focus mode is active.

### Changed
- Removed the dashboard profile section to reduce clutter and keep the main screen task-oriented.
- Updated major dashboard containers to use max-height constraints with internal scrolling.
- Improved mobile responsiveness across the dashboard, navigation, shop, and habit modal flows.
- Made mobile actions larger and easier to tap, with better stacking and spacing on small screens.
- Made navigation and shop category controls more mobile-friendly with horizontal scrolling behavior where needed.
- Tightened hero copy and section density for smaller viewports.

### Fixed
- Normalized habit list label rendering and improved narrow-screen action layouts.

## 0.2.0 - HabitQuest Gamification Release

### Added
- Built the full HabitQuest dashboard experience on Next.js App Router with TypeScript, Tailwind, Zustand, Framer Motion, and Recharts.
- Added local-first persistence for habits, completions, EXP history, wallet, achievements, challenges, cosmetics, equipped items, daily rewards, and level unlocks.
- Added habit CRUD, daily completion tracking, EXP progression, streak bonuses, analytics, and seeded starter data.
- Added daily login coin rewards and perfect-day completion coin rewards with duplicate-claim protection.
- Added weekly and monthly challenge systems with progress tracking, reward claiming, and exclusive title rewards.
- Added RPG-style shop, inventory, purchase flow, equip flow, rarity tiers, and locked states.
- Added full achievement system with unlock rewards, notifications, and dedicated achievements page.
- Added level-based feature unlocks for titles, weekly challenges, frames, monthly challenges, and legendary cosmetics.
- Added routed pages for `/shop` and `/achievements`.
- Added actual SVG avatar and profile frame artwork for shop and profile previews.

### Changed
- Replaced the starter landing page with a dark RPG dashboard UI.
- Refactored app state around a centralized gamification reconciliation flow in the Zustand store.
- Updated the app shell, navigation, profile display, and dashboard layout for the new progression systems.
- Updated README with routes, structure, persistence model, and migration guidance.

### Fixed
- Added migration-safe localStorage loading so legacy saved data does not crash when new schema fields are missing.
- Hardened reward logic to prevent duplicate daily rewards and duplicate achievement payouts.
