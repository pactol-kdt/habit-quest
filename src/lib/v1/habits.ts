import "server-only";

import { getCurrentUser } from "~/lib/auth/session";
import { ensureDatabase } from "~/lib/db";
import { loadCatalogFromDb } from "~/lib/db/catalog-repository";
import {
  loadNormalizedSave,
  persistGamePatch,
  persistHabitCreate,
  persistHabitDelete,
  persistHabitUpdate,
  persistCompletionReflection,
} from "~/lib/db/habitquest-repository";
import { buildGamePatch, type GamePatch } from "~/lib/habitquest/game-patch";
import { resolvePersistentGameState } from "~/lib/habitquest/game-resolution";
import {
  applyArchiveHabit,
  applyCreateHabit,
  applyDeleteHabit,
  applyPauseHabit,
  applyRestoreHabit,
  applyResumeHabit,
  applyUpdateHabit,
} from "~/lib/habitquest/habit-crud-mutations";
import {
  applyCompleteHabitForToday,
  applyUncompleteHabitForToday,
} from "~/lib/habitquest/habit-mutations";
import { petStageAdvanced } from "~/lib/habitquest/pet";
import { notifyFriendsOfPetStage, notifyFriendsOfStreakMilestone, notifyNudgersIfDayCleared } from "~/lib/v1/friends";
import { coerceFormValues, isValidDateKey } from "~/lib/v1/parse";
import { authorizeOccurrence, isCompletionReflectionRecord, latestActivityDate } from "@habitquest/shared";
import type { CompletionReflectionRecord, Habit, HabitCompletion, RewardSystems, UserProgress } from "~/types/habitquest";

export type HabitActionResult =
  | ({
      status: "ok";
      habitId: string;
      date: string;
      completion: HabitCompletion | null;
      rewardSystems: Pick<RewardSystems, "todayCombo" | "comboDate"> | RewardSystems;
    } & Omit<GamePatch, "completions" | "rewardSystems">)
  | { status: "unauthenticated" }
  | { status: "error"; error: string };

export type HabitBatchActionResult =
  | ({
      status: "ok";
      date: string;
      completions: Array<{ habitId: string; completion: HabitCompletion }>;
      rewardSystems: Pick<RewardSystems, "todayCombo" | "comboDate"> | RewardSystems;
    } & Omit<GamePatch, "completions" | "rewardSystems">)
  | { status: "unauthenticated" }
  | { status: "error"; error: string };

export type HabitCrudActionResult =
  | {
      status: "ok";
      habitId: string;
      habit: Habit | null;
      userProgress?: Pick<
        UserProgress,
        | "totalExp"
        | "level"
        | "currentStreak"
        | "bestStreak"
        | "totalCompletedHabits"
        | "lastCompletedDate"
      >;
      updatedAt: string;
    }
  | { status: "unauthenticated" }
  | { status: "error"; error: string };

export type ListHabitsResult =
  | { status: "ok"; habits: Habit[]; updatedAt: string }
  | { status: "unauthenticated" }
  | { status: "error"; error: string };

function patchResponse(patch: GamePatch, updatedAt: string): Omit<GamePatch, "completions" | "rewardSystems"> {
  const { completions: _completions, rewardSystems: _rewardSystems, ...rest } = patch;
  return { ...rest, updatedAt };
}

export async function listHabits(): Promise<ListHabitsResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { status: "unauthenticated" };
  }

  try {
    const database = await ensureDatabase();
    const catalog = await loadCatalogFromDb(database);
    const existing = await loadNormalizedSave(database, user.id, catalog);
    if (!existing) {
      return { status: "error", error: "No cloud save found." };
    }

    return {
      status: "ok",
      habits: existing.data.habits,
      updatedAt: existing.updatedAt,
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to list habits.",
    };
  }
}

/**
 * Complete a habit for a local calendar day. Caller sends habitId + dateKey only.
 */
export async function completeHabit(
  habitId: string,
  dateKey: string,
  minimum = false,
  timeZone: string | null = null,
): Promise<HabitActionResult> {
  if (!habitId || typeof habitId !== "string") {
    return { status: "error", error: "habitId is required." };
  }
  if (!isValidDateKey(dateKey)) {
    return { status: "error", error: "dateKey must be YYYY-MM-DD." };
  }

  const batch = await completeHabits([habitId], dateKey, minimum ? [habitId] : [], timeZone);
  if (batch.status !== "ok") {
    return batch;
  }

  const entry = batch.completions.find((item) => item.habitId === habitId);
  if (!entry) {
    return { status: "error", error: "Missing completion." };
  }

  const { status: _s, date, completions: _c, ...patchFields } = batch;
  return {
    status: "ok",
    habitId,
    date,
    completion: entry.completion,
    ...patchFields,
  };
}

/**
 * Complete many habits for one local calendar day in a single load + write.
 * Resolves live-day rewards and persists only dirty rows; returns a GamePatch.
 */
export async function completeHabits(
  habitIdsInput: string[],
  dateKey: string,
  minimumHabitIds: string[] = [],
  timeZone: string | null = null,
): Promise<HabitBatchActionResult> {
  const habitIds = [...new Set(habitIdsInput.filter((id) => typeof id === "string" && id))];
  const minimumIds = new Set(minimumHabitIds);
  if (!habitIds.length) {
    return { status: "error", error: "habitIds are required." };
  }
  if (!isValidDateKey(dateKey)) {
    return { status: "error", error: "dateKey must be YYYY-MM-DD." };
  }
  const user = await getCurrentUser();
  if (!user) {
    return { status: "unauthenticated" };
  }

  const database = await ensureDatabase();
  const catalog = await loadCatalogFromDb(database);

  try {
    const existing = await loadNormalizedSave(database, user.id, catalog);
    if (!existing) {
      return { status: "error", error: "No cloud save found." };
    }

    const decision = authorizeOccurrence({
      savedZone: existing.occurrenceTimeZone,
      requestedZone: timeZone,
      dateKey,
      latestDate: latestActivityDate(existing.data),
    });
    if (!decision.ok) {
      return { status: "error", error: decision.error };
    }

    const before = existing.data;
    let working = before;
    const prepared: HabitCompletion[] = [];
    const toInsert: HabitCompletion[] = [];
    const errors: string[] = [];

    for (const habitId of habitIds) {
      const mutation = applyCompleteHabitForToday(working, habitId, dateKey, {
        minimum: minimumIds.has(habitId),
      });
      if (!mutation.ok || !mutation.completion) {
        const alreadyCleared = working.completions.find(
          (entry) => entry.habitId === habitId && entry.date === dateKey,
        );
        if (alreadyCleared && /already completed today/i.test(mutation.ok ? "" : mutation.error)) {
          prepared.push(alreadyCleared);
          continue;
        }
        errors.push(mutation.ok ? `${habitId}: Missing completion.` : `${habitId}: ${mutation.error}`);
        continue;
      }
      working = mutation.data;
      prepared.push(mutation.completion);
      toInsert.push(mutation.completion);
    }

    if (!prepared.length) {
      return {
        status: "error",
        error: errors[0] ?? "No habits could be cleared.",
      };
    }

    if (!toInsert.length) {
      return {
        status: "ok",
        date: dateKey,
        completions: prepared.map((completion) => ({
          habitId: completion.habitId,
          completion,
        })),
        rewardSystems: {
          todayCombo: working.rewardSystems.todayCombo,
          comboDate: working.rewardSystems.comboDate,
        },
        updatedAt: existing.updatedAt,
        wallet: working.wallet,
        userProgress: {
          totalExp: working.userProgress.totalExp,
          level: working.userProgress.level,
          currentStreak: working.userProgress.currentStreak,
          bestStreak: working.userProgress.bestStreak,
          totalCompletedHabits: working.userProgress.totalCompletedHabits,
          lastCompletedDate: working.userProgress.lastCompletedDate,
        },
      };
    }

    const resolution = resolvePersistentGameState(working, { today: dateKey });
    const patch = buildGamePatch(before, resolution.data);
    const saved = await persistGamePatch(database, user.id, patch, {
      saved: existing.occurrenceTimeZone,
      next: decision.persistZone,
    });
    void notifyNudgersIfDayCleared(database, user.id, dateKey).catch(() => {
      // Clearing the habit already succeeded. A finish notice must not fail the clear.
    });
    const petStage = petStageAdvanced(before.completions.length, resolution.data.completions.length);
    if (petStage) {
      void notifyFriendsOfPetStage(database, user.id, petStage.id).catch(() => {
        // Clearing the habit already succeeded. A pet notice must not fail the clear.
      });
    }
    if (resolution.data.userProgress.currentStreak > before.userProgress.currentStreak) {
      void notifyFriendsOfStreakMilestone(
        database,
        user.id,
        resolution.data.userProgress.currentStreak,
        dateKey,
      ).catch(() => {
        // Clearing the habit already succeeded. A streak notice must not fail the clear.
      });
    }

    return {
      status: "ok",
      date: dateKey,
      completions: prepared.map((completion) => ({
        habitId: completion.habitId,
        completion,
      })),
      rewardSystems: resolution.data.rewardSystems,
      ...patchResponse(patch, saved.updatedAt),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to complete habits.";
    // Duplicate key = already cleared on the server — return those rows as success.
    if (/duplicate|uniq_completions/i.test(message)) {
      const refreshed = await loadNormalizedSave(database, user.id, catalog);
      const recovered =
        refreshed?.data.completions
          .filter((entry) => entry.date === dateKey && habitIds.includes(entry.habitId))
          .map((completion) => ({ habitId: completion.habitId, completion })) ?? [];
      if (refreshed && recovered.length) {
        return {
          status: "ok",
          date: dateKey,
          completions: recovered,
          rewardSystems: refreshed.data.rewardSystems,
          updatedAt: refreshed.updatedAt,
          wallet: refreshed.data.wallet,
          userProgress: {
            totalExp: refreshed.data.userProgress.totalExp,
            level: refreshed.data.userProgress.level,
            currentStreak: refreshed.data.userProgress.currentStreak,
            bestStreak: refreshed.data.userProgress.bestStreak,
            totalCompletedHabits: refreshed.data.userProgress.totalCompletedHabits,
            lastCompletedDate: refreshed.data.userProgress.lastCompletedDate,
          },
        };
      }
      return { status: "error", error: "Already completed today." };
    }
    return { status: "error", error: message };
  }
}

/**
 * Undo a pending clear for a local calendar day. Caller sends habitId + dateKey only.
 */
export async function uncompleteHabit(
  habitId: string,
  dateKey: string,
  timeZone: string | null = null,
): Promise<HabitActionResult> {
  if (!habitId || typeof habitId !== "string") {
    return { status: "error", error: "habitId is required." };
  }
  if (!isValidDateKey(dateKey)) {
    return { status: "error", error: "dateKey must be YYYY-MM-DD." };
  }
  const user = await getCurrentUser();
  if (!user) {
    return { status: "unauthenticated" };
  }

  try {
    const database = await ensureDatabase();
    const catalog = await loadCatalogFromDb(database);
    const existing = await loadNormalizedSave(database, user.id, catalog);
    if (!existing) {
      return { status: "error", error: "No cloud save found." };
    }

    const decision = authorizeOccurrence({
      savedZone: existing.occurrenceTimeZone,
      requestedZone: timeZone,
      dateKey,
      latestDate: latestActivityDate(existing.data),
    });
    if (!decision.ok) {
      return { status: "error", error: decision.error };
    }

    const before = existing.data;
    const mutation = applyUncompleteHabitForToday(before, habitId, dateKey);
    if (!mutation.ok) {
      return { status: "error", error: mutation.error };
    }

    const resolution = resolvePersistentGameState(mutation.data, { today: dateKey });
    const patch = buildGamePatch(before, resolution.data);
    const saved = await persistGamePatch(database, user.id, patch, {
      saved: existing.occurrenceTimeZone,
      next: decision.persistZone,
    });

    return {
      status: "ok",
      habitId,
      date: dateKey,
      completion: null,
      rewardSystems: resolution.data.rewardSystems,
      ...patchResponse(patch, saved.updatedAt),
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to undo habit clear.",
    };
  }
}

export async function recordHabitReflection(
  habitId: string,
  dateKey: string,
  reflection: unknown,
): Promise<
  | { status: "ok"; habitId: string; date: string; completion: HabitCompletion }
  | { status: "unauthenticated" }
  | { status: "error"; error: string }
> {
  if (!habitId || typeof habitId !== "string") {
    return { status: "error", error: "habitId is required." };
  }
  if (!isValidDateKey(dateKey)) {
    return { status: "error", error: "dateKey must be YYYY-MM-DD." };
  }
  if (!isCompletionReflectionRecord(reflection)) {
    return { status: "error", error: "reflection is invalid." };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { status: "unauthenticated" };
  }

  try {
    const database = await ensureDatabase();
    const saved = await persistCompletionReflection(
      database,
      user.id,
      habitId,
      dateKey,
      reflection as CompletionReflectionRecord,
    );
    if (!saved) {
      return { status: "error", error: "No finish found for that day." };
    }
    return {
      status: "ok",
      habitId,
      date: dateKey,
      completion: saved,
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to save reflection.",
    };
  }
}

export async function createHabit(
  values: unknown,
  habitId?: string,
): Promise<HabitCrudActionResult> {
  try {
    const formValues = coerceFormValues(values);
    if (!formValues) {
      return { status: "error", error: "Invalid habit form values." };
    }

    const user = await getCurrentUser();
    if (!user) {
      return { status: "unauthenticated" };
    }

    const database = await ensureDatabase();
    const catalog = await loadCatalogFromDb(database);
    const existing = await loadNormalizedSave(database, user.id, catalog);
    if (!existing) {
      return { status: "error", error: "No cloud save found." };
    }

    const mutation = applyCreateHabit(existing.data, formValues, habitId);
    if (!mutation.ok || !mutation.habit) {
      return { status: "error", error: mutation.ok ? "Missing habit." : mutation.error };
    }

    const saved = await persistHabitCreate(database, user.id, mutation.habit);
    return {
      status: "ok",
      habitId: saved.habit.id,
      habit: saved.habit,
      updatedAt: saved.updatedAt,
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to create habit.",
    };
  }
}

export async function updateHabit(
  habitId: string,
  values: unknown,
): Promise<HabitCrudActionResult> {
  try {
    const formValues = coerceFormValues(values);
    if (!habitId || !formValues) {
      return { status: "error", error: "Invalid habit update." };
    }

    const user = await getCurrentUser();
    if (!user) {
      return { status: "unauthenticated" };
    }

    const database = await ensureDatabase();
    const catalog = await loadCatalogFromDb(database);
    const existing = await loadNormalizedSave(database, user.id, catalog);
    if (!existing) {
      return { status: "error", error: "No cloud save found." };
    }

    const mutation = applyUpdateHabit(existing.data, habitId, formValues);
    if (!mutation.ok || !mutation.habit) {
      return { status: "error", error: mutation.ok ? "Missing habit." : mutation.error };
    }

    const saved = await persistHabitUpdate(database, user.id, mutation.habit);
    return {
      status: "ok",
      habitId: saved.habit.id,
      habit: saved.habit,
      updatedAt: saved.updatedAt,
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to update habit.",
    };
  }
}

export async function deleteHabit(habitId: string): Promise<HabitCrudActionResult> {
  try {
    if (!habitId) {
      return { status: "error", error: "habitId is required." };
    }

    const user = await getCurrentUser();
    if (!user) {
      return { status: "unauthenticated" };
    }

    const database = await ensureDatabase();
    const catalog = await loadCatalogFromDb(database);
    const existing = await loadNormalizedSave(database, user.id, catalog);
    if (!existing) {
      return { status: "error", error: "No cloud save found." };
    }

    const mutation = applyDeleteHabit(existing.data, habitId);
    if (!mutation.ok) {
      return { status: "error", error: mutation.error };
    }

    const saved = await persistHabitDelete(
      database,
      user.id,
      habitId,
      {
        totalExp: mutation.data.userProgress.totalExp,
        level: mutation.data.userProgress.level,
        currentStreak: mutation.data.userProgress.currentStreak,
        bestStreak: mutation.data.userProgress.bestStreak,
        totalCompletedHabits: mutation.data.userProgress.totalCompletedHabits,
        lastCompletedDate: mutation.data.userProgress.lastCompletedDate,
      },
      mutation.removedExpHistoryIds,
    );

    return {
      status: "ok",
      habitId: saved.habitId,
      habit: null,
      userProgress: {
        totalExp: mutation.data.userProgress.totalExp,
        level: mutation.data.userProgress.level,
        currentStreak: mutation.data.userProgress.currentStreak,
        bestStreak: mutation.data.userProgress.bestStreak,
        totalCompletedHabits: mutation.data.userProgress.totalCompletedHabits,
        lastCompletedDate: mutation.data.userProgress.lastCompletedDate,
      },
      updatedAt: saved.updatedAt,
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to delete habit.",
    };
  }
}

export async function setHabitLifecycle(
  habitId: string,
  action: "archive" | "restore" | "pause" | "resume",
  pauseUntil: string | null,
): Promise<HabitCrudActionResult> {
  try {
    if (!habitId) {
      return { status: "error", error: "habitId is required." };
    }

    const user = await getCurrentUser();
    if (!user) {
      return { status: "unauthenticated" };
    }

    const database = await ensureDatabase();
    const catalog = await loadCatalogFromDb(database);
    const existing = await loadNormalizedSave(database, user.id, catalog);
    if (!existing) {
      return { status: "error", error: "No cloud save found." };
    }

    const mutation =
      action === "archive"
        ? applyArchiveHabit(existing.data, habitId)
        : action === "restore"
          ? applyRestoreHabit(existing.data, habitId)
          : action === "pause"
            ? applyPauseHabit(existing.data, habitId, pauseUntil)
            : applyResumeHabit(existing.data, habitId);
    if (!mutation.ok || !mutation.habit) {
      return { status: "error", error: mutation.ok ? "Missing habit." : mutation.error };
    }

    const before = new Map(existing.data.habits.map((habit) => [habit.id, JSON.stringify(habit)]));
    let updatedAt = new Date().toISOString();
    for (const habit of mutation.data.habits) {
      if (before.get(habit.id) === JSON.stringify(habit)) {
        continue;
      }
      const saved = await persistHabitUpdate(database, user.id, habit);
      updatedAt = saved.updatedAt;
    }

    return {
      status: "ok",
      habitId: mutation.habitId,
      habit: mutation.data.habits.find((habit) => habit.id === habitId) ?? mutation.habit,
      updatedAt,
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Failed to update habit.",
    };
  }
}
