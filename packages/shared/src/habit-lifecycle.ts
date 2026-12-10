import type {
  Habit,
  HabitArchiveInterval,
  HabitCompletion,
  HabitPauseInterval,
  HabitRecurrence,
  HabitSchedulePeriod,
} from "./types";

export type ScheduleCertainty = "recorded" | "untracked" | "unknown";

export interface ScheduleView {
  certainty: ScheduleCertainty;
  recurrence: HabitRecurrence;
  customDays: number[];
}

export type OccurrenceKind =
  | "completed-full"
  | "completed-minimum"
  | "missed"
  | "paused"
  | "archived"
  | "not-scheduled"
  | "unknown"
  | "upcoming";

function lifecycleId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function weekday(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year!, (month ?? 1) - 1, day ?? 1).getDay();
}

export function isDateKey(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export function emptyLifecycleFields(): Pick<
  Habit,
  "archivedAt" | "pausedAt" | "pauseUntil" | "pauseIntervals" | "archiveIntervals" | "schedulePeriods"
> {
  return {
    archivedAt: null,
    pausedAt: null,
    pauseUntil: null,
    pauseIntervals: [],
    archiveIntervals: [],
    schedulePeriods: [],
  };
}

function dateKeyOf(value: string) {
  return value.slice(0, 10);
}

export function normalizePauseIntervals(value: unknown): HabitPauseInterval[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }
    const row = entry as Partial<HabitPauseInterval>;
    if (!isDateKey(row.startedOn) || typeof row.id !== "string") {
      return [];
    }
    return [
      {
        id: row.id,
        startedOn: row.startedOn,
        endedOn: isDateKey(row.endedOn) ? row.endedOn : null,
      },
    ];
  });
}

export function normalizeArchiveIntervals(value: unknown): HabitArchiveInterval[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }
    const row = entry as Partial<HabitArchiveInterval>;
    if (!isDateKey(row.startedOn) || typeof row.id !== "string") {
      return [];
    }
    return [
      {
        id: row.id,
        startedOn: row.startedOn,
        endedOn: isDateKey(row.endedOn) ? row.endedOn : null,
      },
    ];
  });
}

export function normalizeSchedulePeriods(value: unknown): HabitSchedulePeriod[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }
    const row = entry as Partial<HabitSchedulePeriod>;
    if (!isDateKey(row.effectiveFrom) || typeof row.id !== "string") {
      return [];
    }
    if (row.certainty !== "recorded") {
      return [];
    }
    const recurrence: HabitRecurrence =
      row.recurrence === "weekly" || row.recurrence === "custom" ? row.recurrence : "daily";
    const customDays = Array.isArray(row.customDays)
      ? row.customDays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
      : [];
    return [
      {
        id: row.id,
        effectiveFrom: row.effectiveFrom,
        recurrence,
        customDays,
        certainty: "recorded" as const,
      },
    ];
  });
}

export function isArchivedOnDate(habit: Habit, date: string) {
  for (const interval of habit.archiveIntervals ?? []) {
    if (date >= interval.startedOn && (interval.endedOn === null || date < interval.endedOn)) {
      return true;
    }
  }
  if (habit.archivedAt) {
    const started = dateKeyOf(habit.archivedAt);
    const open = (habit.archiveIntervals ?? []).some((interval) => interval.endedOn === null);
    if (!open && date >= started && !(habit.archiveIntervals ?? []).length) {
      return true;
    }
  }
  return false;
}

export function isPausedOnDate(habit: Habit, date: string) {
  for (const interval of habit.pauseIntervals ?? []) {
    if (date >= interval.startedOn && (interval.endedOn === null || date < interval.endedOn)) {
      return true;
    }
  }
  if (habit.pausedAt && !(habit.pauseIntervals ?? []).length) {
    const started = dateKeyOf(habit.pausedAt);
    if (date < started) {
      return false;
    }
    return habit.pauseUntil == null || date < habit.pauseUntil;
  }
  return false;
}

export function scheduleForDate(habit: Habit, date: string): ScheduleView {
  const recorded = (habit.schedulePeriods ?? [])
    .filter((period) => period.certainty === "recorded" && period.effectiveFrom <= date)
    .sort((left, right) => left.effectiveFrom.localeCompare(right.effectiveFrom));
  const latest = recorded[recorded.length - 1];
  if (latest) {
    return {
      certainty: "recorded",
      recurrence: latest.recurrence,
      customDays: latest.customDays,
    };
  }
  if (!(habit.schedulePeriods ?? []).length) {
    return {
      certainty: "untracked",
      recurrence: habit.recurrence,
      customDays: habit.customDays,
    };
  }
  return {
    certainty: "unknown",
    recurrence: habit.recurrence,
    customDays: habit.customDays,
  };
}

export function matchesRecurrence(
  habit: Pick<Habit, "createdAt">,
  date: string,
  recurrence: HabitRecurrence,
  customDays: number[],
) {
  if (recurrence === "daily") {
    return true;
  }
  const day = weekday(date);
  if (recurrence === "weekly") {
    const weeklyDay = customDays.length ? customDays[0]! : weekday(dateKeyOf(habit.createdAt));
    return day === weeklyDay;
  }
  return customDays.includes(day);
}

export function occurrenceOnDate(
  habit: Habit,
  date: string,
  completion: HabitCompletion | null,
  today: string,
): OccurrenceKind {
  if (date < dateKeyOf(habit.createdAt)) {
    return "not-scheduled";
  }
  if (completion) {
    return completion.minimum ? "completed-minimum" : "completed-full";
  }
  if (isArchivedOnDate(habit, date)) {
    return "archived";
  }
  if (isPausedOnDate(habit, date)) {
    return "paused";
  }
  const schedule = scheduleForDate(habit, date);
  if (schedule.certainty !== "recorded") {
    return "unknown";
  }
  if (!matchesRecurrence(habit, date, schedule.recurrence, schedule.customDays)) {
    return "not-scheduled";
  }
  if (date >= today) {
    return "upcoming";
  }
  return "missed";
}

export function shiftDateKey(dateKey: string, days: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year!, (month ?? 1) - 1, day ?? 1);
  date.setDate(date.getDate() + days);
  const nextYear = date.getFullYear();
  const nextMonth = `${date.getMonth() + 1}`.padStart(2, "0");
  const nextDay = `${date.getDate()}`.padStart(2, "0");
  return `${nextYear}-${nextMonth}-${nextDay}`;
}

/**
 * Individual habit streak over known scheduled days.
 * Paused, archived, and not-scheduled days are skipped.
 * Unknown days end the run so a missing history cannot bridge a streak.
 * Full and minimum finishes both count. Global streaks are unchanged.
 */
export function individualHabitStreak(
  habit: Habit,
  completions: HabitCompletion[],
  today: string,
) {
  const byDate = new Map(
    completions.filter((entry) => entry.habitId === habit.id).map((entry) => [entry.date, entry]),
  );
  const start = dateKeyOf(habit.createdAt);
  const dates: string[] = [];
  for (let date = start; date <= today; date = shiftDateKey(date, 1)) {
    dates.push(date);
    if (dates.length > 800) {
      break;
    }
  }

  let best = 0;
  let running = 0;
  for (const date of dates) {
    const kind = occurrenceOnDate(habit, date, byDate.get(date) ?? null, today);
    if (kind === "completed-full" || kind === "completed-minimum") {
      running += 1;
      best = Math.max(best, running);
      continue;
    }
    if (kind === "missed" || kind === "unknown") {
      running = 0;
    }
  }

  let current = 0;
  for (let index = dates.length - 1; index >= 0; index -= 1) {
    const date = dates[index]!;
    const kind = occurrenceOnDate(habit, date, byDate.get(date) ?? null, today);
    if (kind === "upcoming" || kind === "paused" || kind === "archived" || kind === "not-scheduled") {
      continue;
    }
    if (kind === "completed-full" || kind === "completed-minimum") {
      current += 1;
      continue;
    }
    break;
  }

  return { current, best };
}

export function appendSchedulePeriod(
  habit: Habit,
  recurrence: HabitRecurrence,
  customDays: number[],
  today: string,
): HabitSchedulePeriod[] {
  const periods = [...(habit.schedulePeriods ?? [])];
  const sameDay = periods.findIndex((period) => period.effectiveFrom === today);
  const next: HabitSchedulePeriod = {
    id: sameDay >= 0 ? periods[sameDay]!.id : lifecycleId("schedule"),
    effectiveFrom: today,
    recurrence,
    customDays: [...customDays],
    certainty: "recorded",
  };
  if (sameDay >= 0) {
    periods[sameDay] = next;
    return periods;
  }
  periods.push(next);
  return periods;
}

export function ensureScheduleBaseline(habit: Habit, today: string): Habit {
  const coversToday = (habit.schedulePeriods ?? []).some(
    (period) => period.certainty === "recorded" && period.effectiveFrom <= today,
  );
  if (coversToday) {
    return habit;
  }
  return {
    ...habit,
    schedulePeriods: appendSchedulePeriod(habit, habit.recurrence, habit.customDays, today),
  };
}

export function initialSchedulePeriod(
  habit: Pick<Habit, "createdAt" | "recurrence" | "customDays">,
): HabitSchedulePeriod[] {
  return [
    {
      id: lifecycleId("schedule"),
      effectiveFrom: dateKeyOf(habit.createdAt),
      recurrence: habit.recurrence,
      customDays: [...habit.customDays],
      certainty: "recorded",
    },
  ];
}

function closeOpenPause(habit: Habit, endedOn: string): Habit {
  const intervals = (habit.pauseIntervals ?? []).map((interval) => {
    if (interval.startedOn > endedOn) {
      return interval;
    }
    if (interval.endedOn === null || interval.endedOn > endedOn) {
      return { ...interval, endedOn };
    }
    return interval;
  });
  return {
    ...habit,
    pausedAt: null,
    pauseUntil: null,
    pauseIntervals: intervals,
  };
}

export function resumeElapsedPause(habit: Habit, today: string): Habit {
  if (!habit.pausedAt || !habit.pauseUntil || habit.pauseUntil > today) {
    return habit;
  }
  return closeOpenPause(habit, habit.pauseUntil);
}

export function refreshHabitLifecycle(habit: Habit, today: string): Habit {
  const resumed = resumeElapsedPause(habit, today);
  return ensureScheduleBaseline(resumed, today);
}

export function pauseHabitRecord(habit: Habit, pauseUntil: string | null, today: string): Habit {
  const resumed =
    habit.pausedAt && habit.pauseUntil && habit.pauseUntil <= today
      ? closeOpenPause(habit, habit.pauseUntil)
      : habit;
  const intervals = [...(resumed.pauseIntervals ?? [])];
  if (resumed.pausedAt) {
    const openIndex = intervals.findIndex((interval) => interval.endedOn === null || interval.endedOn > today);
    if (openIndex >= 0) {
      intervals[openIndex] = { ...intervals[openIndex]!, endedOn: pauseUntil };
    } else {
      intervals.push({
        id: lifecycleId("pause"),
        startedOn: today,
        endedOn: pauseUntil,
      });
    }
  } else {
    intervals.push({
      id: lifecycleId("pause"),
      startedOn: today,
      endedOn: pauseUntil,
    });
  }
  return {
    ...resumed,
    pausedAt: new Date().toISOString(),
    pauseUntil,
    pauseIntervals: intervals,
    updatedAt: new Date().toISOString(),
  };
}

export function resumeHabitRecord(habit: Habit, today: string): Habit {
  const closed = closeOpenPause(habit, today);
  return { ...closed, updatedAt: new Date().toISOString() };
}

export function archiveHabitRecord(habit: Habit, today: string): Habit {
  const resumed = habit.pausedAt ? closeOpenPause(habit, today) : habit;
  return {
    ...resumed,
    archivedAt: new Date().toISOString(),
    archiveIntervals: [
      ...(resumed.archiveIntervals ?? []),
      { id: lifecycleId("archive"), startedOn: today, endedOn: null },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function restoreHabitRecord(habit: Habit, today: string): Habit {
  const intervals = [...(habit.archiveIntervals ?? [])];
  const open = intervals.findIndex((interval) => interval.endedOn === null);
  if (open >= 0) {
    intervals[open] = { ...intervals[open]!, endedOn: today };
  }
  return {
    ...habit,
    archivedAt: null,
    archiveIntervals: intervals,
    updatedAt: new Date().toISOString(),
  };
}
