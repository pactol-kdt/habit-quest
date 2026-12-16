/**
 * User-facing changelog. Newest release first.
 *
 * To add a release:
 * 1. Put a new entry at the top of CHANGELOG.
 * 2. Write what people can do now, in plain language.
 * 3. Only include changes that have already shipped.
 * A date is optional.
 */

export interface ChangelogEntry {
  version: string;
  date?: string;
  title: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "0.21.2",
    date: "December 16, 2026",
    title: "Overall look and daily tracking",
    changes: [
      "Pages share one quieter layout. Goals is its own place for personal challenges, and official weekly and season rewards stay on Rewards.",
      "Habits is the roster: schedule, tracking, mastery, and edit. Finish today's habits on Today.",
      "A count or amount habit still shows one quick add and Finish. Adjust is in the habit menu, next to Details, and it opens in a dialog. Timers and Undo finish work as before.",
      "Finish records only what is still missing. Reaching the number by itself still does not finish the habit.",
      "On a phone, the header shows your character, level, coins, and Shop. The bottom bar is Today, Habits, Goals, Rewards, and You.",
      "Locked, ready, and claimed rewards say so in words, not only by color.",
      "Save progress stays available for a guest. Friends still need an account.",
    ],
  },
  {
    version: "0.21.1",
    date: "December 15, 2026",
    title: "Personal challenge experience",
    changes: [
      "Personal challenges open on the goal you are pursuing, with creation in its own guided step.",
      "You choose a plain-language goal, such as finishing a habit, reaching a measured total, or building a streak.",
      "The target step offers quick choices, a duration, and a suggested pace. That pace does not change the habit itself.",
      "A scheduled challenge can be edited before it starts. After it starts, the goal stays fixed and the name can still change.",
      "Reaching the goal is celebrated without coins or experience. The final result is still saved when the challenge ends.",
    ],
  },
  {
    version: "0.21.0",
    date: "December 15, 2026",
    title: "Personal challenges",
    changes: [
      "You can set a personal challenge beside the official weekly and monthly ones. It is optional, and Today stays the same.",
      "A challenge can count finishes, full finishes, a measured total, several habits, consistency, or a habit streak.",
      "Today's recorded activity can count. Earlier days do not. The goal uses your occurrence dates, including midnight in your timezone.",
      "Reaching the goal shows right away. The final result waits until the last day, so a correction can still change it before then.",
      "Personal challenges do not pay coins, experience, or mastery. Official challenge rewards stay the same.",
    ],
  },
  {
    version: "0.20.1",
    date: "December 11, 2026",
    title: "Safer measured progress",
    changes: [
      "A progress retry that fell out of the recent list is ignored, so an old tap cannot be counted twice.",
      "A timer uses the timezone where it was started. Midnight stays put when the server clock is in another zone.",
      "Signed-in habit saves keep quantity, count, and duration targets.",
      "The next day opens at midnight in your timezone. Switching timezone cannot open tomorrow early or reopen a day you already recorded.",
      "A delayed progress change that is still recent is kept. An older retry is ignored.",
      "Mastery, Calendar, and Details stay on one line, including on a narrow screen.",
    ],
  },
  {
    version: "0.20.0",
    date: "December 11, 2026",
    title: "Measured habits",
    changes: [
      "A habit can stay a simple check, or it can track a quantity, a count, or a duration. Existing habits stay simple.",
      "Record progress through the day. A finish is still a separate action, and it still pays once.",
      "A minimum finish can be upgraded to a full finish the same day. The reward changes to the full finish. It does not pay both.",
      "A duration habit can run one timer. Time is kept if you leave the page. It stops at local midnight instead of spilling into the next day.",
      "Changing a target starts tomorrow if you already logged today. Older days keep the target they used.",
    ],
  },
  {
    version: "0.19.1",
    date: "December 11, 2026",
    title: "Faster mastery ranks",
    changes: [
      "Higher ranks arrive with fewer finishes. A daily habit can reach Apprentice in about 10 full finishes and Legend in about 689. A full finish is still 10 mastery EXP, and a minimum finish is still 5.",
      "Mastery EXP you already earned stays the same. The level and rank move up to match the new curve. Coins and level progress do not change.",
      "Mastery level is how much you have practiced. Consistency is how closely you followed the schedule you chose. A weekly habit is not worth less.",
      "Legend is still the highest rank. Levels keep rising after it.",
    ],
  },
  {
    version: "0.19.0",
    date: "December 11, 2026",
    title: "Habit mastery",
    changes: [
      "Each habit has its own mastery rank and level. A full finish adds 10 mastery EXP. A minimum finish adds 5. Coins and level progress stay the same.",
      "Open a habit to see its rank, habit streak, consistency, a month calendar, and milestones.",
      "The habit streak follows scheduled days. It is separate from the streak on Today. A streak freeze does not protect it.",
      "Paused and archived habits keep their mastery. Days before a schedule was saved stay unknown and are not counted as misses.",
      "Habits shows the rank and level. Today stays focused on finishing.",
    ],
  },
  {
    version: "0.18.1",
    date: "December 11, 2026",
    title: "Shared limits and safer habit edits",
    changes: [
      "Sign-in and password reset limits are stored in the database, so they hold if the app restarts or more than one server is running.",
      "A habit edit applies only to a habit on your own account.",
      "Changing a schedule twice in one day keeps the earlier days on the schedule they already had.",
      "Archiving or pausing a habit the same day you finished it keeps that finish.",
      "Pause, archive, and resume show on the list as soon as they save.",
      "Resuming a habit the same day you paused it puts it back on Today.",
    ],
  },
  {
    version: "0.18.0",
    date: "December 10, 2026",
    title: "Pause, archive, and the same challenge bonus",
    changes: [
      "You can pause a habit until a date, or until you resume it. It leaves Today and reminders, and the history stays.",
      "You can archive a habit and bring it back from Archived. Past finishes, coins, and Kip stay.",
      "Streak freezes are in the Shop, with how many you hold and the last day one protected.",
      "A repeat weekly challenge pays 6 coins, and a repeat monthly challenge pays 15. Claiming it and letting the period end pay the same.",
      "Changing a schedule applies from today. Earlier days keep the schedule they had.",
      "Sign-in and password reset slow down after too many tries.",
    ],
  },
  {
    version: "0.17.0",
    date: "October 2, 2026",
    title: "Small steps count",
    changes: [
      "You can finish a habit with its smallest version on a hard day. It still counts, with less of the usual reward.",
      "Today is less crowded, so your habits stay easier to focus on.",
      "Creating a habit starts with the name, schedule, and difficulty. Cues, stacking, and a tiny version are optional.",
      "New players choose which starter habits they want, or start with one of their own.",
      "HabitQuest may occasionally ask how a finish felt. You can skip it, and that skip stays skipped.",
      "Weekly reviews can point out a habit that may need a smaller version, a different cue, or a schedule change.",
      "When several rewards land together, they show as one short note.",
    ],
  },
  {
    version: "0.16.0",
    title: "Meet Kip",
    changes: [
      "Kip the pet stands on Today and offers one short cheer.",
      "Kip starts as an egg and changes form as you finish more habits. Undo today takes that finish off the count.",
      "Friends can see Kip's form. Your habit names stay hidden.",
    ],
  },
];

const SEEN_KEY = "habitquest:changelog-seen";

export const CHANGELOG_SEEN_EVENT = "habitquest:changelog-seen";

export function getLatestChangelogEntry() {
  return CHANGELOG[0] ?? null;
}

export function isChangelogUnseen(seenVersion: string | null) {
  const latest = getLatestChangelogEntry();
  return Boolean(latest && seenVersion !== latest.version);
}

export function readSeenChangelogVersion() {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function markChangelogSeen(version: string) {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(SEEN_KEY, version);
    window.dispatchEvent(new Event(CHANGELOG_SEEN_EVENT));
  } catch {
    // Private browsing can block storage. The page still works.
  }
}
