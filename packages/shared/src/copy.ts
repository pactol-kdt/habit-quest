import type { UserProgress } from "./types";

export type MotivationalCopy = {
  headline: string;
  support: string;
};

function timeOfDayHeadline(hour = new Date().getHours()) {
  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 17) {
    return "Keep the pace";
  }
  if (hour < 21) {
    return "Close strong";
  }
  return "One more clear";
}

/**
 * Short, inclusive home copy — works for first-day players and streak veterans.
 * RPG flavor stays light; the line should feel like a product, not a monologue.
 */
export function getMotivationalGreeting(progress: UserProgress): MotivationalCopy {
  const headline = timeOfDayHeadline();
  const streak = progress.currentStreak;

  if (streak >= 30) {
    return {
      headline,
      support: `Day ${streak}. Rare consistency — protect the streak.`,
    };
  }

  if (streak >= 14) {
    return {
      headline,
      support: `Day ${streak}. You're in the rhythm. Stack today's wins.`,
    };
  }

  if (streak >= 7) {
    return {
      headline,
      support: `Day ${streak}. The chain is warm — keep it going.`,
    };
  }

  if (streak >= 3) {
    return {
      headline,
      support: "Momentum is building. One clear at a time.",
    };
  }

  if (streak >= 1) {
    return {
      headline,
      support: "Nice start. Come back tomorrow and the streak grows.",
    };
  }

  if (progress.level >= 5) {
    return {
      headline,
      support: "You're leveled up — make today count with a clear.",
    };
  }

  return {
    headline,
    support: "Clear what you can. One habit is a full win.",
  };
}

/** Cheer lines the pet may say. The page picks one at random. */
export function buildPetSpeechLines(input: { name: string; done: number; due: number }) {
  const name = input.name.trim();
  if (input.due <= 0) {
    return [
      "Nothing's due. I'm glad you're here.",
      "Rest. I'll stay right here.",
      ...(name ? [`Rest up, ${name}. I'll be here.`] : []),
    ];
  }
  if (input.done >= input.due) {
    return [
      "You finished. I'm proud of you.",
      "That's the list. Well done.",
      "You closed it. I'm cheering.",
      ...(name ? [`I'm proud of you, ${name}.`] : []),
    ];
  }
  return [
    "You've got this.",
    "I'm with you. Clear one.",
    "You showed up. That's the win.",
    "One habit is enough. I believe in you.",
    ...(name ? [`${name}, you've got this.`] : []),
  ];
}

/** Concise page heroes — catchy, not lore-dump. */
export const PAGE_HEROES = {
  habits: {
    eyebrow: "Habits",
    title: "All habits",
    support: "Manage the roster here. Finish today's habits on Today.",
  },
  shop: {
    eyebrow: "Shop",
    title: "Cosmetics",
    support: "Spend coins on titles, frames, avatars, and themes. Equip them in Inventory.",
  },
  leaderboard: {
    eyebrow: "Social",
    title: "Streak board",
    support: "See who is holding the longest streak. An account is required to appear.",
  },
  week: {
    eyebrow: "Rewards",
    title: "This week",
    support: "The official weekly challenge pays coins and experience. Personal goals live on Goals.",
  },
  season: {
    eyebrow: "Rewards",
    title: "Season rewards",
    support: "Season levels, the monthly challenge, and quest chapters.",
  },
  achievements: {
    eyebrow: "Character",
    title: "Achievements",
    support: "Milestones unlocked as you build the habit. They stay out of the daily list.",
  },
  guides: {
    eyebrow: "Guide",
    title: "How it works",
    support: "Short answers for stacking, streaks, official challenges, goals, and rewards.",
  },
  profile: {
    eyebrow: "Character",
    title: "Your profile",
    support: "Identity, level, pet, activity, and account.",
  },
  inventory: {
    eyebrow: "Character",
    title: "Inventory",
    support: "Equip what you own. Locked items say where they come from.",
  },
  settings: {
    eyebrow: "Settings",
    title: "Your setup",
    support: "Reminders, version, and local details.",
  },
} as const;

/** First-run / replayable how-to. Keep each lesson one job. */
export const TUTORIAL_LESSONS = [
  {
    id: "stack",
    eyebrow: "Stack",
    title: "Hook it onto a cue",
    body: "Habits stick when they follow something you already do. Write the automatic moment, then the new action.",
    points: [
      "After I pour coffee, I will stretch.",
      "You can also chain After habit 1 → habit 2.",
    ],
  },
  {
    id: "clear",
    eyebrow: "Done",
    title: "Tap to finish today",
    body: "Home is today's due list. Tap a habit when you're done. Miss-tap? Undo anytime today.",
    points: ["Habits is the full roster — stack, edit, and browse there.", "One finish is a full win."],
  },
  {
    id: "lockin",
    eyebrow: "Today",
    title: "Rewards land now",
    body: "A Done adds level progress, season progress, and counts toward this week's 15 habits. Undo anytime today if you tapped by mistake. Opening later still catches up days you missed.",
    points: [
      "Streak counts as soon as you finish.",
      "Spendable coins in the nav are already yours.",
    ],
  },
  {
    id: "loop",
    eyebrow: "Daily loop",
    title: "Then do it again tomorrow",
    body: "Finish what's due. Keep the streak with at least one finish a day. Spend coins in Shop. Guides has the full rulebook.",
    points: ["Shop is in the main map with Week and Season.", "Replay this anytime from Habits."],
  },
] as const;
