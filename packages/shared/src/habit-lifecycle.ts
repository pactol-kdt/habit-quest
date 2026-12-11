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

/**
 * Safety stop for a corrupt created-at date. About 328 years of daily checks.
 * Not a product cap on real habit history.
 */
export const HABIT_HISTORY_WALK_LIMIT = 120_000;

export type HabitDayContext =
  | "future"
  | "before-habit"
  | "archived"
  | "paused"
  | "unknown"
  | "unscheduled"
  | "scheduled";

export type HabitDayFinish = "full" | "minimum" | null;

export type HabitDaySummary =
  | "future"
  | "before-habit"
  | "full"
  | "minimum"
  | "full-unverified"
  | "minimum-unverified"
  | "missed"
  | "unscheduled"
  | "paused"
  | "archived"
  | "unknown"
  | "today-pending";

export interface HabitDayFacts {
  date: string;
  /** Finish evidence, kept even when the schedule for that day is unknown or inactive. */
  finish: HabitDayFinish;
  /** Lifecycle and schedule context. Independent of whether a finish exists. */
  context: HabitDayContext;
  /** Verified individual-streak step. Unknown history breaks. Inactive days skip. */
  streak: "count" | "break" | "skip";
  /** Consistency bucket. Paused, archived, unknown, and unscheduled days are excluded. */
  consistency: "completed" | "missed" | "exclude";
  summary: HabitDaySummary;
}

function lifecycleId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function dateKeyWeekday(date: string) {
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
  const day = dateKeyWeekday(date);
  if (recurrence === "weekly") {
    const weeklyDay = customDays.length ? customDays[0]! : dateKeyWeekday(dateKeyOf(habit.createdAt));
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
 * One completion per calendar date. A full finish wins when the same date
 * was also stored as a minimum finish. Records without `minimum: true`
 * are full finishes, including older saves that omit the field.
 */
export function indexHabitCompletions(completions: HabitCompletion[], habitId: string) {
  const byDate = new Map<string, HabitCompletion>();
  for (const entry of completions) {
    if (!entry || entry.habitId !== habitId || !isDateKey(entry.date)) {
      continue;
    }
    const existing = byDate.get(entry.date);
    if (!existing || (existing.minimum === true && entry.minimum !== true)) {
      byDate.set(entry.date, entry);
    }
  }
  return byDate;
}

export function inclusiveDateSpan(start: string, end: string) {
  if (!isDateKey(start) || !isDateKey(end) || start > end) {
    return null;
  }
  const [startYear, startMonth, startDay] = start.split("-").map(Number);
  const [endYear, endMonth, endDay] = end.split("-").map(Number);
  const ms =
    Date.UTC(endYear!, (endMonth ?? 1) - 1, endDay ?? 1) -
    Date.UTC(startYear!, (startMonth ?? 1) - 1, startDay ?? 1);
  if (!Number.isFinite(ms)) {
    return null;
  }
  return Math.round(ms / 86_400_000) + 1;
}

/**
 * Classifies one local date for mastery, streaks, consistency, and the calendar.
 * A finish is reported even when the schedule is unknown or the habit was inactive.
 * Future dates are never misses. Today stays open until it is finished or the day ends.
 */
export function describeHabitDay(
  habit: Habit,
  date: string,
  completion: HabitCompletion | null,
  today: string,
): HabitDayFacts {
  const finish: HabitDayFinish = completion ? (completion.minimum === true ? "minimum" : "full") : null;
  if (!isDateKey(date) || !isDateKey(today)) {
    return {
      date,
      finish,
      context: "unknown",
      streak: "break",
      consistency: "exclude",
      summary: "unknown",
    };
  }
  if (date > today) {
    return {
      date,
      finish,
      context: isArchivedOnDate(habit, date) ? "archived" : "future",
      streak: "skip",
      consistency: "exclude",
      summary: "future",
    };
  }

  const created = dateKeyOf(habit.createdAt);
  if (isDateKey(created) && date < created) {
    return {
      date,
      finish,
      context: "before-habit",
      streak: "skip",
      consistency: "exclude",
      summary: finish === "full" ? "full-unverified" : finish === "minimum" ? "minimum-unverified" : "before-habit",
    };
  }

  const archived = isArchivedOnDate(habit, date);
  const paused = !archived && isPausedOnDate(habit, date);
  const schedule = scheduleForDate(habit, date);
  const recorded = schedule.certainty === "recorded";
  const scheduled =
    recorded && matchesRecurrence(habit, date, schedule.recurrence, schedule.customDays);
  const context: HabitDayContext = archived
    ? "archived"
    : paused
      ? "paused"
      : !recorded
        ? "unknown"
        : scheduled
          ? "scheduled"
          : "unscheduled";

  const kind = occurrenceOnDate(habit, date, completion, today);
  let streak: HabitDayFacts["streak"];
  if (kind === "completed-full" || kind === "completed-minimum") {
    if (!recorded) {
      streak = "break";
    } else if (!scheduled) {
      streak = "skip";
    } else {
      streak = "count";
    }
  } else if (kind === "missed" || kind === "unknown") {
    streak = "break";
  } else {
    streak = "skip";
  }

  const consistency: HabitDayFacts["consistency"] =
    context === "scheduled" && finish
      ? "completed"
      : context === "scheduled" && !finish && date < today
        ? "missed"
        : "exclude";

  let summary: HabitDaySummary;
  if (context === "scheduled" && !finish && date === today) {
    summary = "today-pending";
  } else if (finish && context === "scheduled") {
    summary = finish;
  } else if (finish) {
    summary = finish === "minimum" ? "minimum-unverified" : "full-unverified";
  } else if (context === "scheduled") {
    summary = "missed";
  } else if (
    context === "archived" ||
    context === "paused" ||
    context === "unknown" ||
    context === "unscheduled" ||
    context === "future" ||
    context === "before-habit"
  ) {
    summary = context;
  } else {
    summary = "unknown";
  }

  return { date, finish, context, streak, consistency, summary };
}

function recordedStreakStart(habit: Habit, today: string) {
  let earliest: string | null = null;
  for (const period of habit.schedulePeriods ?? []) {
    if (period.certainty !== "recorded" || !isDateKey(period.effectiveFrom)) {
      continue;
    }
    if (!earliest || period.effectiveFrom < earliest) {
      earliest = period.effectiveFrom;
    }
  }
  if (!earliest) {
    return null;
  }
  const created = dateKeyOf(habit.createdAt);
  const start = isDateKey(created) && created > earliest ? created : earliest;
  if (!isDateKey(start) || start > today) {
    return null;
  }
  const span = inclusiveDateSpan(start, today);
  if (span !== null && span > HABIT_HISTORY_WALK_LIMIT) {
    return shiftDateKey(today, -(HABIT_HISTORY_WALK_LIMIT - 1));
  }
  return start;
}

/**
 * Verified individual streak over recorded scheduled occurrences.
 * Full and minimum finishes both count. Paused, archived, and unscheduled days are skipped.
 * Unknown schedule days stop the run, even when a finish was recorded there.
 * Today does not break the streak while it is still open. The calendar streak is unchanged.
 */
export function individualHabitStreak(
  habit: Habit,
  completions: HabitCompletion[],
  today: string,
) {
  if (!isDateKey(today)) {
    return { current: 0, best: 0 };
  }
  const start = recordedStreakStart(habit, today);
  if (!start) {
    return { current: 0, best: 0 };
  }
  const byDate = indexHabitCompletions(completions, habit.id);

  let best = 0;
  let running = 0;
  let guard = 0;
  for (let date = start; date <= today && guard < HABIT_HISTORY_WALK_LIMIT; guard += 1) {
    const effect = describeHabitDay(habit, date, byDate.get(date) ?? null, today).streak;
    if (effect === "count") {
      running += 1;
      best = Math.max(best, running);
    } else if (effect === "break") {
      running = 0;
    }
    const next = shiftDateKey(date, 1);
    if (next <= date) {
      break;
    }
    date = next;
  }

  let current = 0;
  guard = 0;
  for (let date = today; date >= start && guard < HABIT_HISTORY_WALK_LIMIT; guard += 1) {
    const effect = describeHabitDay(habit, date, byDate.get(date) ?? null, today).streak;
    if (effect === "count") {
      current += 1;
    } else if (effect === "break") {
      break;
    }
    const previous = shiftDateKey(date, -1);
    if (previous >= date) {
      break;
    }
    date = previous;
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
