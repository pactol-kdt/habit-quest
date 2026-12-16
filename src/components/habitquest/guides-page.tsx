"use client";

import Link from "next/link";
import { GlassCard } from "~/components/habitquest/glass-card";
import { PageHeader } from "~/components/habitquest/page-header";
import {
  COMEBACK_COINS,
  COMEBACK_EXP,
  COMEBACK_MIN_GAP_DAYS,
  COMBO_COIN_THRESHOLDS,
  COMBO_EXP_PER_EXTRA_CLEAR,
  CRIT_CHANCE,
  MAX_STREAK_FREEZES,
  STREAK_FREEZE_COST,
  STREAK_FREEZE_MILESTONES,
} from "~/lib/habitquest/constants";
import { PAGE_HEROES } from "~/lib/habitquest/copy";

const COMBO_THRESHOLDS_LABEL = COMBO_COIN_THRESHOLDS.join("/");
const FREEZE_MILESTONES_LABEL = STREAK_FREEZE_MILESTONES.join("/");
const CRIT_PERCENT = Math.round(CRIT_CHANCE * 100);

const GUIDE_SECTIONS = [
  {
    title: "The habit loop",
    body: "Every lasting habit is trigger → motivation → response → reward. HabitQuest lets you design the loop: stack a trigger onto something you already do, name the motivation (identity or feeling), set a bare minimum response, then enjoy the intrinsic win plus level progress that lands when you tap Done.",
  },
  {
    title: "Personal challenges",
    body: "Goals holds optional personal challenges. Create one from a plain-language goal: finish a habit, reach a measured total, build a streak, hold a consistency rate, or combine several habits. Templates are inside that flow and do not create habits. The target step offers quick choices and a suggested pace, and that pace does not change the habit. You can edit a challenge before it starts. After it starts, the goal stays put and you can still rename it. Reaching it does not pay coins, experience, or mastery. Official weekly and monthly challenges on Rewards still do. Today's activity can count, and earlier days do not. The final result is saved after the last day.",
  },
  {
    title: "Measured habits",
    body: "A habit can stay a simple check. It can also track pages, reps, or minutes. On Today, a count or amount shows one quick add and Finish. Finish means you did the full amount. It fills only what is still missing and records the full finish. Reaching the number by adding does not finish it by itself. A minimum, when the habit has one, is shown on the card and can be recorded once you reach it. Adjust is in the habit menu. It opens a dialog, so the card stays the same size. It can add a custom amount, set today's total, or correct a mistake. Undo finish takes back the completion and leaves the logged amount. A minimum finish can be upgraded to a full finish later the same day, and that pays the difference once. A timer shows Start, then Pause and Save. It keeps time from the clock, belongs to the day you started it, and does not roll into tomorrow. One timer runs at a time.",
  },
  {
    title: "Habit stacking",
    body: "Chains only: After habit 1 → habit 2 → habit 3. Each habit can have one next step. Free-text triggers (“after coffee”) still work anytime; linked stacks unlock a single Next glow when the previous clear lands.",
  },
  {
    title: "Triggers & reminders",
    body: "Time and place are optional cues — when and where you usually do the habit. They sort today's list. If reminders are on, phone push fires during that cue's hour while the habit is still due (around the hour, not the exact minute). Habits without a time get a 6:00 AM digest. Times follow your timezone.",
  },
  {
    title: "Pet",
    body: "On Today the pet, Kip, stands in the portrait spot and says one cheering line in a chat bubble. The line is chosen at random and changes when you refresh or finish a habit. Kip starts as an egg and hatches on your first finish, then changes form at 10, 30, 100, and 300 finishes. Easy and hard habits count the same. Undo today takes that finish off the count. A missed day leaves Kip where it is. The name stays Kip. Friends see the form, and Activity tells them when it changes.",
  },
  {
    title: "Pause",
    body: "Open a habit in Habits and pause it until a date, or until you resume it. The date you pick is the day it starts again. While paused it leaves Today and reminders, and it does not earn a finish. History and mastery stay. A pause does not keep the calendar streak alive, and a paused day does not break that habit's own streak.",
  },
  {
    title: "Archive",
    body: "Archive a habit in Habits when you want it out of Today without losing it. It stops future reminders. Open Archived to restore it. Past finishes, mastery, coins, level progress, and Kip stay. Restoring continues the same habit.",
  },
  {
    title: "Habit mastery",
    body: "Open a habit in Habits to see its rank, level, and lifetime mastery EXP. A full finish adds 10. A minimum finish adds 5. Logging part of a measured habit does not add mastery. Difficulty, bonus rolls, coins, level progress, and how often the habit is scheduled do not change that. A daily habit can reach Apprentice in about 10 full finishes and Legend in about 689. A weekly habit takes more finishes only because each week has one of them. Mastery level is practice. Consistency is how closely you followed the schedule you chose. Ranks are Novice, Apprentice, Adept, Expert, Master, Grandmaster, and Legend. Levels keep rising after Legend. Milestones are notes. They do not pay coins or level progress, and undoing a finish can move one back.",
  },
  {
    title: "Habit streak",
    body: "Each habit has its own streak: scheduled days finished in a row. A full finish and a minimum finish both count. A missed scheduled day breaks it. Paused, archived, and off days are skipped. A day with no saved schedule stops the verified streak, even if a finish is recorded there. Today does not break it until the day ends. This is not the streak on Today. A streak freeze protects only that streak.",
  },
  {
    title: "Consistency",
    body: "Consistency is scheduled finishes divided by scheduled finishes plus misses. The 30-day range is today and the 29 days before it. The 90-day range is today and the 89 days before it. Both include today. An unfinished today waits until you finish or the day ends. Paused, archived, unscheduled, and unknown days stay out of the percentage. If a range has no scheduled days on record, it says there is not enough history. Lifetime finishes still count those days toward mastery. The calendar shows a recorded finish even when the schedule for that day is unknown.",
  },
  {
    title: "Streaks & freezes",
    body: `Complete at least one habit each day to keep your streak. Pausing a habit does not protect that streak. Freezes auto-spend when you miss exactly one day and return the next morning — that protected day still counts, so 10 days + one freeze + 10 days is a 21-day streak. Earn freezes at ${FREEZE_MILESTONES_LABEL}-day milestones, or buy one in the Shop for ${STREAK_FREEZE_COST} coins (max ${MAX_STREAK_FREEZES} held). The Shop shows how many you hold and the last day a freeze protected.`,
  },
  {
    title: "Comeback bonus",
    body: `After a gap of ${COMEBACK_MIN_GAP_DAYS}+ days, your first clear of the day grants a comeback bonus (+${COMEBACK_COINS} coins, +${COMEBACK_EXP} level progress). Comebacks can only trigger about once per week.`,
  },
  {
    title: "This week",
    body: "Complete 15 habits this week. The bar on Today tracks that goal, and you claim it there when it is full. Week shows the same goal. The first time you finish it grants a title. Later weeks pay the same coins and level progress, plus 6 coins. The monthly climb pays 15 coins once its title is already yours. Claiming it and letting the period end pay the same.",
  },
  {
    title: "Undo today",
    body: "A Done adds level progress, season progress, and progress toward this week's 15 habits immediately, plus coins. Undo anytime today to take them back. If you already spent those coins, undo can leave your balance below zero until you earn more — Shop says so before you buy. Opening on a later day still catches up days you missed.",
  },
  {
    title: "Bonus finish",
    body: `Each habit has a ${CRIT_PERCENT}% chance to grant double level progress once per day. Undo and redo keep the same roll. Harder habits swing more.`,
  },
  {
    title: "Several in one day",
    body: `Each finish after the first adds +${COMBO_EXP_PER_EXTRA_CLEAR} level progress, plus coins at ${COMBO_THRESHOLDS_LABEL} finishes. It pays as you go. Today shows how many you've finished.`,
  },
  {
    title: "Season rewards",
    body: "Available from level 1. Habit finishes contribute season XP (40 XP per level, track to level 30). Open Season to review tiers, claim rewards, and work the monthly climb (2000 level progress this month — title on first clear). Quest chapters unlock at level 3: complete habits, hard clears, or hold a streak, then claim coins, level progress, and exclusive themes. Claiming the finale finishes the season and counts toward Seasons finished. The track resets each calendar month.",
  },
  {
    title: "Themes",
    body: "Equip a theme in Inventory. Ember comes from quest chapter 2, Aurora from chapter 3. Buy Coastal Mist, Archive Sepia, and Midnight in the Shop.",
  },
  {
    title: "Cosmetics",
    body: "Equip titles, frames, and avatars in Inventory, opened from Profile. Buy them in the Shop. Exclusive titles are not sold: Weekly Vanguard from 15 habits this week, Monthly Archon from the monthly climb, and Season Cleared from the season finale.",
  },
  {
    title: "Account & sync",
    body: "You can try HabitQuest as a guest on this device. Create an account to keep that run. Signing in to an existing account loads that account and drops the guest run, even when the account has no habits yet.",
  },
];

export function GuidesPage() {
  const hero = PAGE_HEROES.guides;

  return (
    <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
      <PageHeader
        eyebrow={hero.eyebrow}
        title={hero.title}
        support={hero.support}
        actions={
          <>
            <Link href="/personal" className="hq-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 text-sm">
              Goals
            </Link>
            <Link href="/week" className="hq-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 text-sm">
              This week
            </Link>
            <Link href="/season" className="hq-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 text-sm">
              Season
            </Link>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        {GUIDE_SECTIONS.map((section) => (
          <GlassCard key={section.title} className="h-full rounded-[0.9rem] sm:rounded-[1.15rem]">
            <h2 className="text-xl font-semibold text-white">{section.title}</h2>
            <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
              {section.body}
            </p>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
