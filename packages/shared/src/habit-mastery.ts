import {
  dateKeyWeekday,
  describeHabitDay,
  HABIT_HISTORY_WALK_LIMIT,
  inclusiveDateSpan,
  indexHabitCompletions,
  individualHabitStreak,
  isDateKey,
  shiftDateKey,
  type HabitDayFacts,
} from "./habit-lifecycle";
import type { Habit, HabitCompletion } from "./types";

/**
 * Mastery EXP (MXP) is derived from completion records.
 * A full finish is worth 10. A minimum finish is worth 5.
 * Difficulty, critical hits, combos, character level, challenges, season XP,
 * achievements, comebacks, streak freezes, shop purchases, and habit frequency
 * do not change it.
 *
 * v0.19.1 curve. Leaving level L costs `20 + 2 * (L - 1)` MXP, which is
 * `2 * L + 18`. Cumulative MXP to reach level L is `(L - 1) * (L + 18)`.
 * Level 1 starts at 0. Rank names still unlock at levels 1, 5, 10, 20, 30, 50,
 * and 75. v0.19.0 used `10 * L * (L - 1)` cumulative and `20 * L` to leave a
 * level. Lifetime MXP did not change; only the derived level and rank did.
 *
 * There is no gameplay level cap. `MASTERY_LEVEL_SEARCH_LIMIT` stops the search
 * before a threshold could leave the safe-integer range. At that bound the bar
 * reads complete and the level does not advance. Legend is far below it.
 */
export const FULL_FINISH_MXP = 10;
export const MINIMUM_FINISH_MXP = 5;

export const MASTERY_RANKS = [
  { id: "novice", label: "Novice", minLevel: 1 },
  { id: "apprentice", label: "Apprentice", minLevel: 5 },
  { id: "adept", label: "Adept", minLevel: 10 },
  { id: "expert", label: "Expert", minLevel: 20 },
  { id: "master", label: "Master", minLevel: 30 },
  { id: "grandmaster", label: "Grandmaster", minLevel: 50 },
  { id: "legend", label: "Legend", minLevel: 75 },
] as const;

export type MasteryRankId = (typeof MASTERY_RANKS)[number]["id"];
export type MasteryRank = (typeof MASTERY_RANKS)[number];

/** Computational search bound, not a rank cap. See the file comment. */
export const MASTERY_LEVEL_SEARCH_LIMIT = 1_000_000;

export const LIFETIME_FINISH_MILESTONES = [1, 10, 25, 50, 100, 250, 500, 1000] as const;
export const VERIFIED_STREAK_MILESTONES = [3, 7, 14, 30, 50, 100] as const;

export type ConsistencyWindow = "30" | "90" | "all";

export interface MasteryProgress {
  masteryExp: number;
  level: number;
  expIntoLevel: number;
  expForNextLevel: number;
  remainingExp: number;
  /** 0–100. Exact level boundaries sit at 0% of the new level. */
  progressPercent: number;
  rank: MasteryRank;
  nextRank: MasteryRank | null;
  /** MXP still needed to reach the next named rank, or null at Legend. */
  expToNextRank: number | null;
}

export interface FinishCounts {
  full: number;
  minimum: number;
}

export interface ConsistencySnapshot {
  window: ConsistencyWindow;
  /** Inclusive local start. Every window includes today. */
  start: string;
  /** Inclusive local end. Always today when today is a date key. */
  end: string;
  includesToday: true;
  /**
   * Unfinished today is omitted from the ratio.
   * A finish today is included. Today is never treated as a miss.
   */
  todayStatus: "included" | "open" | "outside";
  completedEligible: number;
  knownEligible: number;
  missed: number;
  paused: number;
  archived: number;
  unscheduled: number;
  unknown: number;
  /** Null when the range has no verified eligible occurrences. Not 0% or 100%. */
  percent: number | null;
  /** True only when a corrupt span hit the walk guard. Real histories are not trimmed. */
  historyTruncated: boolean;
}

export interface HabitMasterySnapshot {
  progress: MasteryProgress;
  fullFinishCount: number;
  minimumFinishCount: number;
  lifetimeFinishes: number;
  currentStreak: number;
  bestStreak: number;
  consistency: ConsistencySnapshot;
}

export interface MasteryMilestone {
  id: string;
  category: "finishes" | "streak" | "rank";
  label: string;
  achieved: boolean;
  current: number;
  target: number;
}

export interface MasteryMilestoneState {
  achieved: MasteryMilestone[];
  nextFinish: MasteryMilestone | null;
  nextStreak: MasteryMilestone | null;
  nextRank: MasteryMilestone | null;
}

export interface HabitCalendarCell {
  date: string;
  inMonth: boolean;
  facts: HabitDayFacts;
}

function sanitizeCount(value: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER);
}

function sanitizeExp(value: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  if (value >= Number.MAX_SAFE_INTEGER) {
    return Number.MAX_SAFE_INTEGER;
  }
  return Math.floor(value);
}

/** MXP required to leave level L. Level 1 costs 20. */
export function masteryExpToLeaveLevel(level: number) {
  if (typeof level !== "number" || !Number.isInteger(level) || level < 1) {
    return 0;
  }
  if (level >= MASTERY_LEVEL_SEARCH_LIMIT) {
    return 0;
  }
  return 2 * level + 18;
}

/** Cumulative MXP required to be at level L. Level 1 is 0. */
export function cumulativeMasteryExpForLevel(level: number) {
  if (typeof level !== "number" || !Number.isInteger(level) || level <= 1) {
    return 0;
  }
  if (level > MASTERY_LEVEL_SEARCH_LIMIT) {
    return Number.MAX_SAFE_INTEGER;
  }
  const cumulative = (level - 1) * (level + 18);
  if (!Number.isSafeInteger(cumulative) || cumulative < 0) {
    return Number.MAX_SAFE_INTEGER;
  }
  return cumulative;
}

export function masteryExpFromFinishCounts(fullFinishCount: number, minimumFinishCount: number) {
  const full = sanitizeCount(fullFinishCount);
  const minimum = sanitizeCount(minimumFinishCount);
  const exp = full * FULL_FINISH_MXP + minimum * MINIMUM_FINISH_MXP;
  if (!Number.isSafeInteger(exp) || exp < 0) {
    return Number.MAX_SAFE_INTEGER;
  }
  return exp;
}

export function masteryRankForLevel(level: number): MasteryRank {
  const safe = typeof level === "number" && Number.isInteger(level) && level >= 1 ? level : 1;
  let current: MasteryRank = MASTERY_RANKS[0];
  for (const rank of MASTERY_RANKS) {
    if (safe >= rank.minLevel) {
      current = rank;
    }
  }
  return current;
}

export function nextMasteryRank(level: number): MasteryRank | null {
  const safe = typeof level === "number" && Number.isInteger(level) && level >= 1 ? level : 1;
  return MASTERY_RANKS.find((rank) => rank.minLevel > safe) ?? null;
}

export function masteryLevelFromExp(masteryExp: number) {
  const safe = sanitizeExp(masteryExp);
  if (safe <= 0) {
    return 1;
  }
  let low = 1;
  let high = 1;
  while (high < MASTERY_LEVEL_SEARCH_LIMIT && cumulativeMasteryExpForLevel(high) <= safe) {
    const next = Math.min(MASTERY_LEVEL_SEARCH_LIMIT, high * 2);
    if (next === high) {
      break;
    }
    high = next;
  }
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2);
    if (cumulativeMasteryExpForLevel(mid) <= safe) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low;
}

export function masteryProgressFromExp(masteryExp: number): MasteryProgress {
  const safe = sanitizeExp(masteryExp);
  const level = masteryLevelFromExp(safe);
  const floor = cumulativeMasteryExpForLevel(level);
  const expIntoLevel = Math.max(0, safe - floor);
  const atNumericCeiling = level >= MASTERY_LEVEL_SEARCH_LIMIT;
  // At the search bound, into-level and the denominator match so the bar is full
  // without a next level the search cannot represent.
  const expForNextLevel = atNumericCeiling ? expIntoLevel : masteryExpToLeaveLevel(level);
  const remainingExp = atNumericCeiling ? 0 : Math.max(0, expForNextLevel - expIntoLevel);
  const progressPercent = atNumericCeiling
    ? 100
    : expForNextLevel <= 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((expIntoLevel / expForNextLevel) * 1000) / 10));
  const rank = masteryRankForLevel(level);
  const nextRank = nextMasteryRank(level);
  const expToNextRank = nextRank
    ? Math.max(0, cumulativeMasteryExpForLevel(nextRank.minLevel) - safe)
    : null;
  return {
    masteryExp: safe,
    level,
    expIntoLevel,
    expForNextLevel,
    remainingExp,
    progressPercent: Number.isFinite(progressPercent) ? progressPercent : 0,
    rank,
    nextRank,
    expToNextRank,
  };
}

/**
 * Counts each habit date once.
 * Omitted or false `minimum` is a full finish, so older records stay full finishes.
 * A future date does not grant MXP. Calling this again with the same records
 * returns the same counts.
 */
export function finishCountsByHabit(completions: HabitCompletion[], today: string) {
  const counts = new Map<string, FinishCounts>();
  const grouped = new Map<string, HabitCompletion[]>();
  for (const entry of completions) {
    if (!entry || typeof entry.habitId !== "string") {
      continue;
    }
    const list = grouped.get(entry.habitId);
    if (list) {
      list.push(entry);
    } else {
      grouped.set(entry.habitId, [entry]);
    }
  }
  for (const [habitId, entries] of grouped) {
    counts.set(habitId, finishCountsFromEntries(entries, habitId, today));
  }
  return counts;
}

export function finishCountsForHabit(completions: HabitCompletion[], habitId: string, today: string) {
  return finishCountsFromEntries(completions, habitId, today);
}

function finishCountsFromEntries(completions: HabitCompletion[], habitId: string, today: string) {
  const byDate = indexHabitCompletions(completions, habitId);
  let full = 0;
  let minimum = 0;
  const futureBounded = isDateKey(today);
  for (const [date, entry] of byDate) {
    if (futureBounded && date > today) {
      continue;
    }
    if (entry.minimum === true) {
      minimum += 1;
    } else {
      full += 1;
    }
  }
  return { full, minimum };
}

function emptyConsistency(window: ConsistencyWindow, start: string, end: string): ConsistencySnapshot {
  return {
    window,
    start,
    end,
    includesToday: true,
    todayStatus: "outside",
    completedEligible: 0,
    knownEligible: 0,
    missed: 0,
    paused: 0,
    archived: 0,
    unscheduled: 0,
    unknown: 0,
    percent: null,
    historyTruncated: false,
  };
}

function windowStart(today: string, window: ConsistencyWindow, created: string) {
  if (window === "30") {
    return shiftDateKey(today, -29);
  }
  if (window === "90") {
    return shiftDateKey(today, -89);
  }
  return isDateKey(created) ? created : today;
}

/**
 * Last 30 days means today and the previous 29 local dates (30 dates).
 * Last 90 days means today and the previous 89 local dates.
 * All history runs from the habit's creation date through today.
 * Each window includes today. An unfinished today is left out of the ratio.
 */
export function habitConsistency(
  habit: Habit,
  completions: HabitCompletion[],
  today: string,
  window: ConsistencyWindow,
): ConsistencySnapshot {
  if (!isDateKey(today)) {
    return emptyConsistency(window, today, today);
  }
  const created = habit.createdAt.slice(0, 10);
  const createdKey = isDateKey(created) ? created : today;
  const start = windowStart(today, window, createdKey);
  const rangeStart = start < createdKey ? createdKey : start;
  const snapshot = emptyConsistency(window, rangeStart, today);
  if (rangeStart > today) {
    return snapshot;
  }
  const span = inclusiveDateSpan(rangeStart, today);
  const historyTruncated = span !== null && span > HABIT_HISTORY_WALK_LIMIT;
  const walkStart = historyTruncated
    ? shiftDateKey(today, -(HABIT_HISTORY_WALK_LIMIT - 1))
    : rangeStart;
  snapshot.start = walkStart;
  snapshot.historyTruncated = historyTruncated;
  const byDate = indexHabitCompletions(completions, habit.id);

  let guard = 0;
  for (let date = walkStart; date <= today && guard < HABIT_HISTORY_WALK_LIMIT; guard += 1) {
    const facts = describeHabitDay(habit, date, byDate.get(date) ?? null, today);
    if (facts.consistency === "completed") {
      snapshot.completedEligible += 1;
    } else if (facts.consistency === "missed") {
      snapshot.missed += 1;
    } else if (facts.context === "paused") {
      snapshot.paused += 1;
    } else if (facts.context === "archived") {
      snapshot.archived += 1;
    } else if (facts.context === "unscheduled") {
      snapshot.unscheduled += 1;
    } else if (facts.context === "unknown") {
      snapshot.unknown += 1;
    }
    if (date === today) {
      if (facts.consistency === "completed") {
        snapshot.todayStatus = "included";
      } else if (facts.summary === "today-pending") {
        snapshot.todayStatus = "open";
      }
    }
    const next = shiftDateKey(date, 1);
    if (next <= date) {
      break;
    }
    date = next;
  }

  snapshot.knownEligible = snapshot.completedEligible + snapshot.missed;
  snapshot.percent =
    snapshot.knownEligible === 0
      ? null
      : Math.round((snapshot.completedEligible / snapshot.knownEligible) * 1000) / 10;
  if (snapshot.percent !== null && !Number.isFinite(snapshot.percent)) {
    snapshot.percent = null;
  }
  return snapshot;
}

export function habitMasterySnapshot(
  habit: Habit,
  completions: HabitCompletion[],
  today: string,
  window: ConsistencyWindow = "30",
): HabitMasterySnapshot {
  const counts = finishCountsForHabit(completions, habit.id, today);
  const progress = masteryProgressFromExp(masteryExpFromFinishCounts(counts.full, counts.minimum));
  const streak = isDateKey(today) ? individualHabitStreak(habit, completions, today) : { current: 0, best: 0 };
  return {
    progress,
    fullFinishCount: counts.full,
    minimumFinishCount: counts.minimum,
    lifetimeFinishes: counts.full + counts.minimum,
    currentStreak: streak.current,
    bestStreak: streak.best,
    consistency: habitConsistency(habit, completions, today, window),
  };
}

function formatCount(value: number) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function milestone(
  category: MasteryMilestone["category"],
  target: number,
  current: number,
  label: string,
): MasteryMilestone {
  return {
    id: `${category}-${target}`,
    category,
    label,
    achieved: current >= target,
    current,
    target,
  };
}

/**
 * Milestones are derived. Undoing a finish removes one when its condition is no longer met.
 * They do not grant coins, character EXP, season XP, or any other reward.
 */
export function masteryMilestones(input: {
  lifetimeFinishes: number;
  bestStreak: number;
  level: number;
}): MasteryMilestoneState {
  const finishes = Math.max(0, Math.floor(input.lifetimeFinishes) || 0);
  const best = Math.max(0, Math.floor(input.bestStreak) || 0);
  const level = Math.max(1, Math.floor(input.level) || 1);
  const achieved: MasteryMilestone[] = [];
  let nextFinish: MasteryMilestone | null = null;
  let nextStreak: MasteryMilestone | null = null;
  let nextRank: MasteryMilestone | null = null;

  for (const target of LIFETIME_FINISH_MILESTONES) {
    const entry = milestone(
      "finishes",
      target,
      finishes,
      target === 1 ? "1 finish" : `${formatCount(target)} finishes`,
    );
    if (entry.achieved) {
      achieved.push(entry);
    } else if (!nextFinish) {
      nextFinish = entry;
    }
  }
  for (const target of VERIFIED_STREAK_MILESTONES) {
    const entry = milestone("streak", target, best, `${formatCount(target)} scheduled finishes in a row`);
    if (entry.achieved) {
      achieved.push(entry);
    } else if (!nextStreak) {
      nextStreak = entry;
    }
  }
  for (const rank of MASTERY_RANKS) {
    if (rank.id === "novice") {
      continue;
    }
    const entry = milestone("rank", rank.minLevel, level, rank.label);
    if (entry.achieved) {
      achieved.push(entry);
    } else if (!nextRank) {
      nextRank = entry;
    }
  }
  return { achieved, nextFinish, nextStreak, nextRank };
}

function monthLength(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

/** One month grid, Sunday-first, including the leading and trailing days needed to fill each week. */
export function buildHabitCalendarMonth(
  habit: Habit,
  completions: HabitCompletion[],
  today: string,
  year: number,
  month: number,
): { year: number; month: number; weeks: HabitCalendarCell[][] } | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 1 || year > 9999) {
    return null;
  }
  if (!isDateKey(today)) {
    return null;
  }
  const length = monthLength(year, month);
  if (!Number.isInteger(length) || length < 28) {
    return null;
  }
  const first = `${year}-${pad(month)}-01`;
  const last = `${year}-${pad(month)}-${pad(length)}`;
  if (!isDateKey(first) || !isDateKey(last)) {
    return null;
  }
  const start = shiftDateKey(first, -dateKeyWeekday(first));
  const end = shiftDateKey(last, 6 - dateKeyWeekday(last));
  const byDate = indexHabitCompletions(completions, habit.id);
  const days: HabitCalendarCell[] = [];
  let guard = 0;
  for (let date = start; date <= end && guard < 42; guard += 1) {
    days.push({
      date,
      inMonth: date >= first && date <= last,
      facts: describeHabitDay(habit, date, byDate.get(date) ?? null, today),
    });
    const next = shiftDateKey(date, 1);
    if (next <= date) {
      break;
    }
    date = next;
  }
  const weeks: HabitCalendarCell[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(days.slice(index, index + 7));
  }
  return { year, month, weeks };
}
