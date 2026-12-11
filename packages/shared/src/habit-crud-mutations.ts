import {
  appendSchedulePeriod,
  archiveHabitRecord,
  initialSchedulePeriod,
  isArchivedOnDate,
  isPausedOnDate,
  pauseHabitRecord,
  restoreHabitRecord,
  resumeHabitRecord,
} from "./habit-lifecycle";
import { clearBrokenStackLinks, canLinkStackAfter, wouldCreateStackCycle } from "./habit-loop";
import {
  timerBlocksLifecycle,
  trackingChangeStartsOn,
  validateTrackingInput,
  withTrackingPeriod,
} from "./habit-tracking";
import { createId, getTodayDateKey, normalizeFormValues } from "./utils";
import type { Habit, HabitFormValues, HabitQuestData } from "./types";

export type HabitCrudResult =
  | {
      ok: true;
      data: HabitQuestData;
      habit: Habit | null;
      habitId: string;
      removedExpHistoryIds: string[];
    }
  | { ok: false; error: string };

function buildHabitFields(values: HabitFormValues) {
  const normalized = normalizeFormValues(values);
  if (!normalized.title) {
    return null;
  }

  return {
    title: normalized.title,
    description: normalized.description,
    difficulty: normalized.difficulty,
    recurrence: normalized.recurrence,
    customDays:
      normalized.recurrence === "custom" || normalized.recurrence === "weekly"
        ? normalized.customDays
        : [],
    stackAfter: normalized.stackAfter,
    stackAfterHabitId: normalized.stackAfterHabitId,
    cueTime: normalized.cueTime,
    cueContext: normalized.cueContext,
    identityWhy: normalized.identityWhy,
    desiredFeeling: normalized.desiredFeeling,
    tinyVersion: normalized.tinyVersion,
    trackingKind: values.trackingKind ?? "simple",
    trackingFull: values.trackingFull ?? "",
    trackingMinimum: values.trackingMinimum ?? "",
    trackingUnit: values.trackingUnit ?? "",
    trackingStep: values.trackingStep ?? "",
  };
}

function applyTrackingFields(habit: Habit, values: HabitFormValues, data: HabitQuestData, today: string) {
  const parsed = validateTrackingInput({
    kind: values.trackingKind ?? "simple",
    fullTarget: values.trackingFull ?? "",
    minimumTarget: values.trackingMinimum ?? "",
    unit: values.trackingUnit ?? "",
    step: values.trackingStep ?? "",
  });
  if (!parsed.ok) {
    return parsed;
  }
  const effectiveFrom = trackingChangeStartsOn(habit, today, data);
  return {
    ok: true as const,
    trackingPeriods: withTrackingPeriod(habit, parsed.period, effectiveFrom),
    effectiveFrom,
  };
}

function resolveChainStackLink(
  habits: Habit[],
  habitId: string,
  stackAfterHabitId: string | null,
): { ok: true; stackAfterHabitId: string | null } | { ok: false; error: string } {
  if (!stackAfterHabitId) {
    return { ok: true, stackAfterHabitId: null };
  }

  if (!habits.some((entry) => entry.id === stackAfterHabitId)) {
    return { ok: true, stackAfterHabitId: null };
  }

  if (stackAfterHabitId === habitId) {
    return { ok: true, stackAfterHabitId: null };
  }

  if (!canLinkStackAfter(habits, stackAfterHabitId, habitId)) {
    return {
      ok: false,
      error: "Chains are one step at a time — that habit already has a next habit.",
    };
  }

  if (wouldCreateStackCycle(habits, habitId, stackAfterHabitId)) {
    return {
      ok: false,
      error: "That stack would loop. Pick an earlier habit in the chain.",
    };
  }

  return { ok: true, stackAfterHabitId };
}

export function applyCreateHabit(
  data: HabitQuestData,
  values: HabitFormValues,
  habitId = createId("habit"),
): HabitCrudResult {
  const fields = buildHabitFields(values);
  if (!fields) {
    return { ok: false, error: "Title is required." };
  }

  const link = resolveChainStackLink(data.habits, habitId, fields.stackAfterHabitId);
  if (!link.ok) {
    return { ok: false, error: link.error };
  }

  const now = new Date().toISOString();
  const today = getTodayDateKey();
  const draft: Habit = {
    id: habitId,
    ...fields,
    stackAfterHabitId: link.stackAfterHabitId,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    pausedAt: null,
    pauseUntil: null,
    pauseIntervals: [],
    archiveIntervals: [],
    schedulePeriods: [],
    trackingPeriods: [],
  };
  const tracking = applyTrackingFields(draft, values, data, today);
  if (!tracking.ok) {
    return { ok: false, error: tracking.error };
  }
  const habit: Habit = { ...draft, trackingPeriods: tracking.trackingPeriods };
  habit.schedulePeriods = initialSchedulePeriod(habit);

  return {
    ok: true,
    data: {
      ...data,
      habits: [habit, ...data.habits],
    },
    habit,
    habitId,
    removedExpHistoryIds: [],
  };
}

export function applyUpdateHabit(
  data: HabitQuestData,
  habitId: string,
  values: HabitFormValues,
): HabitCrudResult {
  const fields = buildHabitFields(values);
  if (!fields) {
    return { ok: false, error: "Title is required." };
  }

  const existing = data.habits.find((entry) => entry.id === habitId);
  if (!existing) {
    return { ok: false, error: "Habit not found." };
  }

  const link = resolveChainStackLink(data.habits, habitId, fields.stackAfterHabitId);
  if (!link.ok) {
    return { ok: false, error: link.error };
  }

  const scheduleChanged =
    existing.recurrence !== fields.recurrence ||
    existing.customDays.join(",") !== fields.customDays.join(",");
  const today = getTodayDateKey();
  const tracking = applyTrackingFields(existing, values, data, today);
  if (!tracking.ok) {
    return { ok: false, error: tracking.error };
  }
  const habit: Habit = {
    ...existing,
    ...fields,
    stackAfterHabitId: link.stackAfterHabitId,
    updatedAt: new Date().toISOString(),
    schedulePeriods: scheduleChanged
      ? appendSchedulePeriod(existing, fields.recurrence, fields.customDays, today)
      : existing.schedulePeriods ?? [],
    trackingPeriods: tracking.trackingPeriods,
  };

  return {
    ok: true,
    data: {
      ...data,
      habits: data.habits.map((entry) => (entry.id === habitId ? habit : entry)),
    },
    habit,
    habitId,
    removedExpHistoryIds: [],
  };
}

export function applyDeleteHabit(
  data: HabitQuestData,
  habitId: string,
): HabitCrudResult {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }

  return {
    ok: true,
    data: {
      ...data,
      habits: clearBrokenStackLinks(
        data.habits.filter((entry) => entry.id !== habitId),
        habitId,
      ),
      dayProgress: (data.dayProgress ?? []).filter((entry) => entry.habitId !== habitId),
      activeTimer: data.activeTimer?.habitId === habitId ? null : data.activeTimer ?? null,
    },
    habit: null,
    habitId,
    removedExpHistoryIds: [],
  };
}

export function applyArchiveHabit(
  data: HabitQuestData,
  habitId: string,
  today = getTodayDateKey(),
): HabitCrudResult {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  if (isArchivedOnDate(habit, today) || habit.archivedAt) {
    return { ok: false, error: "This habit is already archived." };
  }
  if (timerBlocksLifecycle(data, habitId)) {
    return { ok: false, error: "Save or cancel the timer before archiving." };
  }

  const archived = { ...archiveHabitRecord(habit, today), stackAfterHabitId: null };
  return {
    ok: true,
    data: {
      ...data,
      habits: clearBrokenStackLinks(
        data.habits.map((entry) => (entry.id === habitId ? archived : entry)),
        habitId,
      ),
    },
    habit: archived,
    habitId,
    removedExpHistoryIds: [],
  };
}

export function applyRestoreHabit(
  data: HabitQuestData,
  habitId: string,
  today = getTodayDateKey(),
): HabitCrudResult {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  if (!habit.archivedAt && !isArchivedOnDate(habit, today)) {
    return { ok: false, error: "This habit is not archived." };
  }

  const restored = restoreHabitRecord(habit, today);
  return {
    ok: true,
    data: {
      ...data,
      habits: data.habits.map((entry) => (entry.id === habitId ? restored : entry)),
    },
    habit: restored,
    habitId,
    removedExpHistoryIds: [],
  };
}

export function applyPauseHabit(
  data: HabitQuestData,
  habitId: string,
  pauseUntil: string | null,
  today = getTodayDateKey(),
): HabitCrudResult {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  if (habit.archivedAt || isArchivedOnDate(habit, today)) {
    return { ok: false, error: "Restore this habit before pausing it." };
  }
  if (timerBlocksLifecycle(data, habitId)) {
    return { ok: false, error: "Save or cancel the timer before pausing." };
  }
  if (pauseUntil !== null && !/^\d{4}-\d{2}-\d{2}$/.test(pauseUntil)) {
    return { ok: false, error: "Pick a resume date." };
  }
  if (pauseUntil !== null && pauseUntil <= today) {
    return { ok: false, error: "Pick a later date. That day is when it starts again." };
  }

  const paused = pauseHabitRecord(habit, pauseUntil, today);
  return {
    ok: true,
    data: {
      ...data,
      habits: data.habits.map((entry) => (entry.id === habitId ? paused : entry)),
    },
    habit: paused,
    habitId,
    removedExpHistoryIds: [],
  };
}

export function applyResumeHabit(
  data: HabitQuestData,
  habitId: string,
  today = getTodayDateKey(),
): HabitCrudResult {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  if (!habit.pausedAt && !isPausedOnDate(habit, today)) {
    return { ok: false, error: "This habit is not paused." };
  }

  const resumed = resumeHabitRecord(habit, today);
  return {
    ok: true,
    data: {
      ...data,
      habits: data.habits.map((entry) => (entry.id === habitId ? resumed : entry)),
    },
    habit: resumed,
    habitId,
    removedExpHistoryIds: [],
  };
}
