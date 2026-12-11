import type { habits } from "~/lib/db/schema";
import type { Habit } from "~/types/habitquest";

type HabitRow = typeof habits.$inferSelect;

export function habitFromDbRow(row: HabitRow): Habit {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    difficulty: row.difficulty as Habit["difficulty"],
    recurrence: row.recurrence as Habit["recurrence"],
    customDays: Array.isArray(row.customDays) ? row.customDays : [],
    stackAfter: row.stackAfter ?? "",
    stackAfterHabitId: row.stackAfterHabitId ?? null,
    cueTime: row.cueTime ?? null,
    cueContext: row.cueContext ?? "",
    identityWhy: row.identityWhy ?? "",
    desiredFeeling: row.desiredFeeling ?? "",
    tinyVersion: row.tinyVersion ?? "",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt ?? null,
    pausedAt: row.pausedAt ?? null,
    pauseUntil: row.pauseUntil ?? null,
    pauseIntervals: Array.isArray(row.pauseIntervals) ? row.pauseIntervals : [],
    archiveIntervals: Array.isArray(row.archiveIntervals) ? row.archiveIntervals : [],
    schedulePeriods: Array.isArray(row.schedulePeriods) ? row.schedulePeriods : [],
    trackingPeriods: Array.isArray(row.trackingPeriods) ? row.trackingPeriods : [],
  };
}

export function habitToDbValues(userId: string, habit: Habit) {
  return {
    id: habit.id,
    userId,
    title: habit.title,
    description: habit.description,
    difficulty: habit.difficulty,
    recurrence: habit.recurrence,
    customDays: habit.customDays,
    stackAfter: habit.stackAfter,
    stackAfterHabitId: habit.stackAfterHabitId,
    cueTime: habit.cueTime,
    cueContext: habit.cueContext,
    identityWhy: habit.identityWhy,
    desiredFeeling: habit.desiredFeeling,
    tinyVersion: habit.tinyVersion,
    archivedAt: habit.archivedAt ?? null,
    pausedAt: habit.pausedAt ?? null,
    pauseUntil: habit.pauseUntil ?? null,
    pauseIntervals: habit.pauseIntervals ?? [],
    archiveIntervals: habit.archiveIntervals ?? [],
    schedulePeriods: habit.schedulePeriods ?? [],
    trackingPeriods: habit.trackingPeriods ?? [],
    createdAt: habit.createdAt,
    updatedAt: habit.updatedAt,
  };
}

export function habitToDbUpdate(habit: Habit) {
  const values = habitToDbValues("", habit);
  return {
    title: values.title,
    description: values.description,
    difficulty: values.difficulty,
    recurrence: values.recurrence,
    customDays: values.customDays,
    stackAfter: values.stackAfter,
    stackAfterHabitId: values.stackAfterHabitId,
    cueTime: values.cueTime,
    cueContext: values.cueContext,
    identityWhy: values.identityWhy,
    desiredFeeling: values.desiredFeeling,
    tinyVersion: values.tinyVersion,
    archivedAt: values.archivedAt,
    pausedAt: values.pausedAt,
    pauseUntil: values.pauseUntil,
    pauseIntervals: values.pauseIntervals,
    archiveIntervals: values.archiveIntervals,
    schedulePeriods: values.schedulePeriods,
    trackingPeriods: values.trackingPeriods,
    updatedAt: values.updatedAt,
  };
}
