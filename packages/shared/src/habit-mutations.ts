import { isArchivedOnDate, isPausedOnDate } from "./habit-lifecycle";
import {
  applyDayProgress,
  applyUpgradeMinimumToFull,
  completionAllowed,
  dayProgressFor,
  trackingForDate,
} from "./habit-tracking";
import { applyCritMultiplier, createDefaultRewardSystems, decrementCombo, getActiveShieldDates, reconcileTodayCombo, rollCritForHabit, updateCombo } from "./rewards";
import { settleHabitDayProgress } from "./day-settlement";
import {
  createId,
  getDifficultyExp,
  getMinimumCompletionExp,
  getStreakBonus,
  getTodayDateKey,
  hasCompletionForDate,
  syncProgress,
} from "./utils";
import type {
  CelebrationEvent,
  HabitCompletion,
  HabitDayProgress,
  HabitQuestData,
  RewardSystems,
  RewardToast,
} from "./types";

export type HabitCompletionSyncResult = {
  habitId: string;
  date: string;
  completion: HabitCompletion | null;
  rewardSystems: Pick<RewardSystems, "todayCombo" | "comboDate">;
};

/**
 * Merge a surgical complete/undo response into the *current* client state so
 * concurrent clears for different habits do not clobber each other.
 */
export function mergeHabitCompletionIntoState(
  current: HabitQuestData,
  result: HabitCompletionSyncResult,
): HabitQuestData {
  const completionsWithout = current.completions.filter(
    (entry) => !(entry.habitId === result.habitId && entry.date === result.date),
  );
  const completions = result.completion
    ? [result.completion, ...completionsWithout]
    : completionsWithout;

  return {
    ...current,
    completions,
    rewardSystems: reconcileTodayCombo(
      {
        ...(current.rewardSystems ?? createDefaultRewardSystems()),
        todayCombo: result.rewardSystems.todayCombo,
        comboDate: result.rewardSystems.comboDate,
      },
      completions,
      result.date,
    ),
  };
}

export type HabitBatchCompletionSyncResult = {
  date: string;
  completions: Array<{ habitId: string; completion: HabitCompletion | null }>;
  rewardSystems: Pick<RewardSystems, "todayCombo" | "comboDate">;
};

/** Merge many same-day clear results from a batch complete response. */
export function mergeHabitCompletionsIntoState(
  current: HabitQuestData,
  result: HabitBatchCompletionSyncResult,
): HabitQuestData {
  const touched = new Set(result.completions.map((entry) => entry.habitId));
  const completionsWithout = current.completions.filter(
    (entry) => !(touched.has(entry.habitId) && entry.date === result.date),
  );
  const added = result.completions
    .map((entry) => entry.completion)
    .filter((entry): entry is HabitCompletion => Boolean(entry));
  const completions = [...added, ...completionsWithout];

  return {
    ...current,
    completions,
    rewardSystems: reconcileTodayCombo(
      {
        ...(current.rewardSystems ?? createDefaultRewardSystems()),
        todayCombo: result.rewardSystems.todayCombo,
        comboDate: result.rewardSystems.comboDate,
      },
      completions,
      result.date,
    ),
  };
}

export type HabitMutationResult =
  | {
      ok: true;
      data: HabitQuestData;
      completion: HabitCompletion | null;
      rewardToasts: RewardToast[];
      celebration: CelebrationEvent | null;
    }
  | { ok: false; error: string };

export type CompleteHabitOptions = {
  /** Finish the tiny version. Counts as done, with reduced level progress and no bonus roll. */
  minimum?: boolean;
};

export function applyCompleteHabitForToday(
  data: HabitQuestData,
  habitId: string,
  today = getTodayDateKey(),
  options: CompleteHabitOptions = {},
): HabitMutationResult {
  if (hasCompletionForDate(data.completions, habitId, today)) {
    return { ok: false, error: "Already completed today." };
  }

  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  if (isArchivedOnDate(habit, today) || habit.archivedAt) {
    return { ok: false, error: "This habit is archived." };
  }
  if (isPausedOnDate(habit, today)) {
    return { ok: false, error: "This habit is paused." };
  }

  const minimum = Boolean(options.minimum);
  if (trackingForDate(habit, today)) {
    const measured = completionAllowed(data, habit, today, minimum);
    if (!measured.ok) {
      return { ok: false, error: measured.error };
    }
  } else if (minimum && !habit.tinyVersion.trim()) {
    return { ok: false, error: "This habit has no minimum version." };
  }

  const isCrit = minimum ? false : rollCritForHabit(habitId, today);
  const baseExp = minimum
    ? getMinimumCompletionExp(habit.difficulty)
    : applyCritMultiplier(getDifficultyExp(habit.difficulty), isCrit);
  const hadCompletionToday = data.completions.some((completion) => completion.date === today);

  let rewardSystems = updateCombo(
    data.rewardSystems ?? createDefaultRewardSystems(),
    today,
  );

  const provisionalCompletion: HabitCompletion = {
    id: createId("completion"),
    habitId,
    date: today,
    expEarned: baseExp,
    streakBonusExp: 0,
    completedAt: new Date().toISOString(),
    crit: isCrit || undefined,
    minimum: minimum || undefined,
  };

  const nextCompletions = [provisionalCompletion, ...data.completions];
  const shieldDates = getActiveShieldDates(rewardSystems);
  const previewProgress = syncProgress(
    data.userProgress,
    nextCompletions,
    {
      totalCompletedHabits: nextCompletions.length,
      totalExp: data.userProgress.totalExp + baseExp,
      expHistory: data.userProgress.expHistory,
    },
    shieldDates,
    today,
  );

  const streakBonus = hadCompletionToday ? 0 : getStreakBonus(previewProgress.currentStreak);
  const completion: HabitCompletion = {
    ...provisionalCompletion,
    streakBonusExp: streakBonus,
  };

  rewardSystems = reconcileTodayCombo(rewardSystems, [completion, ...data.completions], today);

  const nextData: HabitQuestData = {
    ...data,
    completions: [completion, ...data.completions],
    rewardSystems,
  };

  return {
    ok: true,
    data: nextData,
    completion,
    rewardToasts: [],
    celebration: null,
  };
}

/**
 * Attest that a quantity or counter target was actually performed.
 * Raises today's recorded amount to the full target when it is short, then
 * records one full finish or upgrades an existing minimum finish. It never
 * adds the target on top of progress that already meets it.
 */
export function applyFinishTarget(
  data: HabitQuestData,
  habitId: string,
  today: string,
  input: { operationId: string; expectedRevision?: number },
):
  | { ok: true; data: HabitQuestData; progress: HabitDayProgress; completion: HabitCompletion }
  | { ok: false; error: string; needsConfirm?: "downgrade" | "remove" } {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  const period = trackingForDate(habit, today);
  if (!period || (period.kind !== "quantity" && period.kind !== "counter")) {
    return { ok: false, error: "Finish a timed habit from the time you actually logged." };
  }
  const current = dayProgressFor(data, habitId, today);
  const base = current?.amount ?? 0;
  const existing = data.completions.find((entry) => entry.habitId === habitId && entry.date === today) ?? null;
  if (existing && !existing.minimum && base >= period.fullTarget && current) {
    return { ok: true, data, progress: current, completion: existing };
  }

  let working = data;
  let progress = current;
  if (base < period.fullTarget) {
    const raised = applyDayProgress(data, habitId, today, {
      op: "set",
      amount: period.fullTarget,
      operationId: input.operationId,
      expectedRevision: input.expectedRevision,
    });
    if (!raised.ok) {
      return raised;
    }
    working = raised.data;
    progress = raised.progress;
  } else if (input.expectedRevision !== undefined && (current?.revision ?? 0) !== input.expectedRevision) {
    return { ok: false, error: "This progress changed somewhere else. Refresh and try again." };
  }
  if (!progress) {
    return { ok: false, error: "Record the target before finishing." };
  }

  const recorded = working.completions.find((entry) => entry.habitId === habitId && entry.date === today) ?? null;
  if (recorded?.minimum) {
    const upgraded = applyUpgradeMinimumToFull(working, habitId, today);
    if (!upgraded.ok) {
      return upgraded;
    }
    return { ok: true, data: upgraded.data, progress, completion: upgraded.completion };
  }
  if (recorded) {
    return { ok: true, data: working, progress, completion: recorded };
  }
  const finished = applyCompleteHabitForToday(working, habitId, today, { minimum: false });
  if (!finished.ok || !finished.completion) {
    return { ok: false, error: finished.ok ? "Missing completion." : finished.error };
  }
  return { ok: true, data: finished.data, progress, completion: finished.completion };
}

export function applyUncompleteHabitForToday(
  data: HabitQuestData,
  habitId: string,
  today = getTodayDateKey(),
): HabitMutationResult {
  const completion = data.completions.find(
    (entry) => entry.habitId === habitId && entry.date === today,
  );

  if (!completion) {
    return { ok: false, error: "No Done to undo for today." };
  }

  const completions = data.completions.filter((entry) => entry.id !== completion.id);
  const rewardSystems = reconcileTodayCombo(
    decrementCombo(data.rewardSystems ?? createDefaultRewardSystems(), today),
    completions,
    today,
  );

  return {
    ok: true,
    data: {
      ...data,
      completions,
      rewardSystems,
    },
    completion: null,
    rewardToasts: [],
    celebration: null,
  };
}

export type UndoWalletImpact =
  | { ok: false; error: string }
  | {
      ok: true;
      coinsBefore: number;
      coinsAfter: number;
      clawback: number;
      goesNegative: boolean;
    };

/**
 * Simulate undo + live-day settle to see if reclaiming today's coins
 * would leave the wallet negative (e.g. spent Done rewards in the Shop).
 */
export function previewUndoWalletImpact(
  data: HabitQuestData,
  habitId: string,
  today = getTodayDateKey(),
): UndoWalletImpact {
  const mutation = applyUncompleteHabitForToday(data, habitId, today);
  if (!mutation.ok) {
    return { ok: false, error: mutation.error };
  }

  const settled = settleHabitDayProgress(mutation.data, today);
  const coinsBefore = data.wallet.totalCoins;
  const coinsAfter = settled.data.wallet.totalCoins;
  return {
    ok: true,
    coinsBefore,
    coinsAfter,
    clawback: coinsBefore - coinsAfter,
    goesNegative: coinsAfter < 0,
  };
}

/**
 * True when spending `price` now would make undoing any of today's habits
 * leave the wallet below zero. Shop uses this so the reclaim isn't a surprise.
 */
export function previewPurchaseUndoRisk(
  data: HabitQuestData,
  price: number,
  today = getTodayDateKey(),
) {
  if (price <= 0 || data.wallet.totalCoins < price) {
    return { risksClawback: false };
  }

  const afterSpend: HabitQuestData = {
    ...data,
    wallet: {
      ...data.wallet,
      totalCoins: data.wallet.totalCoins - price,
      lifetimeCoinsSpent: data.wallet.lifetimeCoinsSpent + price,
    },
  };

  const habitIds = new Set(
    data.completions.filter((entry) => entry.date === today).map((entry) => entry.habitId),
  );

  for (const habitId of habitIds) {
    const preview = previewUndoWalletImpact(afterSpend, habitId, today);
    if (preview.ok && preview.goesNegative) {
      return { risksClawback: true };
    }
  }

  return { risksClawback: false };
}
