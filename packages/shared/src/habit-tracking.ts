import { isDateKey, occurrenceOnDate, shiftDateKey } from "./habit-lifecycle";
import { applyCritMultiplier, rollCritForHabit } from "./rewards";
import type {
  Habit,
  HabitCompletion,
  HabitDayProgress,
  HabitQuestData,
  HabitTimerSession,
  HabitTrackingPeriod,
  TrackingKind,
} from "./types";
import { createId, getDifficultyExp, getMinimumCompletionExp, getTodayDateKey } from "./utils";

/** Quantity values are stored as thousandths so decimals do not drift. */
export const QUANTITY_SCALE = 1000;
export const QUANTITY_MAX_UNITS = 1_000_000;
export const COUNTER_MAX = 1_000_000;
export const DURATION_MAX_SECONDS = 24 * 60 * 60;
export const UNIT_MAX_LENGTH = 24;
export const OPERATION_ID_LIMIT = 16;

/** Positive sequence prefix on an operation id, for example `17:op_abc`. */
export function operationSequence(operationId: string): number | null {
  const match = /^(\d+):/.exec(operationId);
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value >= 1 ? value : null;
}

/** Highest sequenced id still remembered on a progress row. */
export function operationWatermark(operationIds: readonly string[]): number {
  let watermark = 0;
  for (const operationId of operationIds) {
    const sequence = operationSequence(operationId);
    if (sequence !== null && sequence > watermark) {
      watermark = sequence;
    }
  }
  return watermark;
}

export function nextOperationId(operationIds: readonly string[] | undefined, suffix: string) {
  return `${operationWatermark(operationIds ?? []) + 1}:${suffix}`;
}

/**
 * `replay` is already stored. `stale` fell out of the recent list, or is an
 * unsequenced id that can no longer be told apart from a new one. `fresh` may apply once.
 */
export function classifyRetainedOperation(
  operationIds: readonly string[],
  operationId: string,
): "replay" | "stale" | "fresh" {
  if (operationId && operationIds.includes(operationId)) {
    return "replay";
  }
  const sequence = operationSequence(operationId);
  const watermark = operationWatermark(operationIds);
  if (sequence !== null) {
    // A lower sequence that is still inside the retained window is a delayed
    // sibling, not a replay. A sequence that has fallen out of that window, or
    // a second id that reuses a sequence already stored, is a conflict.
    const occupied = operationIds.some((id) => operationSequence(id) === sequence);
    if (occupied || sequence <= watermark - OPERATION_ID_LIMIT) {
      return "stale";
    }
    return "fresh";
  }
  if (operationIds.length >= OPERATION_ID_LIMIT || watermark > 0) {
    return "stale";
  }
  return "fresh";
}

export const UNIT_PRESETS = [
  "pages",
  "glasses",
  "cups",
  "ml",
  "L",
  "km",
  "m",
  "steps",
  "reps",
  "words",
  "sessions",
  "minutes",
  "hours",
] as const;

export type ProgressEligibility = "not-started" | "in-progress" | "minimum-eligible" | "full-eligible";
export type FinishClass = "none" | "minimum" | "full";

export interface TrackingInput {
  kind: TrackingKind;
  fullTarget: string;
  minimumTarget: string;
  unit: string;
  step: string;
}

export function simpleTracking(): Pick<HabitTrackingPeriod, "kind" | "fullTarget" | "minimumTarget" | "unit" | "step"> {
  return { kind: "simple", fullTarget: 0, minimumTarget: null, unit: "", step: 0 };
}

export function normalizeTrackingPeriods(value: unknown): HabitTrackingPeriod[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const periods: HabitTrackingPeriod[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const row = entry as Partial<HabitTrackingPeriod>;
    if (typeof row.id !== "string" || !isDateKey(row.effectiveFrom)) {
      continue;
    }
    const kind = row.kind;
    if (kind !== "simple" && kind !== "quantity" && kind !== "counter" && kind !== "duration") {
      continue;
    }
    if (kind === "simple") {
      periods.push({
        id: row.id,
        effectiveFrom: row.effectiveFrom,
        kind: "simple",
        fullTarget: 0,
        minimumTarget: null,
        unit: "",
        step: 0,
      });
      continue;
    }
    const fullTarget = finiteInt(row.fullTarget);
    const step = finiteInt(row.step);
    const minimumRaw = row.minimumTarget;
    const minimumTarget =
      minimumRaw === null || minimumRaw === undefined ? null : finiteInt(minimumRaw);
    const unit = typeof row.unit === "string" ? row.unit.trim().slice(0, UNIT_MAX_LENGTH) : "";
    if (fullTarget <= 0 || step <= 0 || !unit) {
      continue;
    }
    if (minimumTarget !== null && (minimumTarget <= 0 || minimumTarget >= fullTarget)) {
      continue;
    }
    periods.push({
      id: row.id,
      effectiveFrom: row.effectiveFrom,
      kind,
      fullTarget,
      minimumTarget,
      unit,
      step,
    });
  }
  return periods.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}

export function trackingForDate(habit: Habit, date: string): HabitTrackingPeriod | null {
  const periods = normalizeTrackingPeriods(habit.trackingPeriods);
  let current: HabitTrackingPeriod | null = null;
  for (const period of periods) {
    if (period.effectiveFrom <= date) {
      current = period;
    }
  }
  return current && current.kind !== "simple" ? current : null;
}

export function isMeasuredHabit(habit: Habit, date: string) {
  return trackingForDate(habit, date) !== null;
}

function finiteInt(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return Math.trunc(value);
}

export function parseProgressEntry(kind: TrackingKind, text: string) {
  const trimmed = text.trim();
  if (trimmed === "0" || /^0\.0{1,3}$/.test(trimmed)) {
    return { ok: true as const, value: 0 };
  }
  return parseScaled(kind, trimmed);
}

function parseScaled(kind: TrackingKind, text: string) {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false as const, error: "Enter a target." };
  }
  if (kind === "quantity") {
    if (!/^\d+(\.\d{1,3})?$/.test(trimmed)) {
      return { ok: false as const, error: "Use up to 3 decimal places." };
    }
    const [whole, fraction = ""] = trimmed.split(".");
    const scaled = Number(whole) * QUANTITY_SCALE + Number(fraction.padEnd(3, "0"));
    if (!Number.isSafeInteger(scaled) || scaled <= 0 || scaled > QUANTITY_MAX_UNITS * QUANTITY_SCALE) {
      return { ok: false as const, error: "That amount is outside the allowed range." };
    }
    return { ok: true as const, value: scaled };
  }
  if (kind === "counter") {
    if (!/^\d+$/.test(trimmed)) {
      return { ok: false as const, error: "Use a whole number." };
    }
    const value = Number(trimmed);
    if (!Number.isSafeInteger(value) || value <= 0 || value > COUNTER_MAX) {
      return { ok: false as const, error: "That count is outside the allowed range." };
    }
    return { ok: true as const, value };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false as const, error: "Use whole minutes." };
  }
  const minutes = Number(trimmed);
  const seconds = minutes * 60;
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > DURATION_MAX_SECONDS) {
    return { ok: false as const, error: "Duration must be between 1 minute and 24 hours." };
  }
  return { ok: true as const, value: seconds };
}

export function validateTrackingInput(input: TrackingInput):
  | { ok: true; period: Omit<HabitTrackingPeriod, "id" | "effectiveFrom"> }
  | { ok: false; error: string } {
  if (input.kind === "simple") {
    return { ok: true, period: simpleTracking() };
  }
  const full = parseScaled(input.kind, input.fullTarget);
  if (!full.ok) {
    return full;
  }
  const minimumText = input.minimumTarget.trim();
  let minimumTarget: number | null = null;
  if (minimumText) {
    const minimum = parseScaled(input.kind, minimumText);
    if (!minimum.ok) {
      return minimum;
    }
    if (minimum.value >= full.value) {
      return { ok: false, error: "The minimum target must be below the full target." };
    }
    minimumTarget = minimum.value;
  }
  const unit = input.unit.trim();
  if (!unit || unit.length > UNIT_MAX_LENGTH) {
    return { ok: false, error: "Add a unit, up to 24 characters." };
  }
  const stepText = input.step.trim() || (input.kind === "duration" ? "1" : "1");
  const step = parseScaled(input.kind, stepText);
  if (!step.ok) {
    return { ok: false, error: input.kind === "duration" ? "Step must be whole minutes." : step.error };
  }
  if (step.value > full.value) {
    return { ok: false, error: "The step cannot be larger than the full target." };
  }
  return {
    ok: true,
    period: {
      kind: input.kind,
      fullTarget: full.value,
      minimumTarget,
      unit,
      step: step.value,
    },
  };
}

export function formatTrackedAmount(kind: TrackingKind, amount: number) {
  if (kind === "quantity") {
    const negative = amount < 0;
    const abs = Math.abs(Math.trunc(amount));
    const whole = Math.floor(abs / QUANTITY_SCALE);
    const fraction = String(abs % QUANTITY_SCALE).padStart(3, "0").replace(/0+$/, "");
    const text = fraction ? `${whole}.${fraction}` : String(whole);
    return negative ? `-${text}` : text;
  }
  if (kind === "duration") {
    const seconds = Math.max(0, Math.trunc(amount));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remain = seconds % 60;
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    if (remain > 0 && minutes === 0) {
      return `${remain}s`;
    }
    return remain > 0 ? `${minutes}m ${remain}s` : `${minutes}m`;
  }
  return String(Math.trunc(amount));
}

export function progressEligibility(amount: number, period: HabitTrackingPeriod | null): ProgressEligibility {
  if (!period || period.kind === "simple") {
    return amount > 0 ? "in-progress" : "not-started";
  }
  const value = Math.max(0, Math.trunc(amount));
  if (value <= 0) {
    return "not-started";
  }
  if (value >= period.fullTarget) {
    return "full-eligible";
  }
  if (period.minimumTarget !== null && value >= period.minimumTarget) {
    return "minimum-eligible";
  }
  return "in-progress";
}

export function dayProgressFor(data: HabitQuestData, habitId: string, date: string) {
  return (data.dayProgress ?? []).find((entry) => entry.habitId === habitId && entry.date === date) ?? null;
}

export function measuredAmount(data: HabitQuestData, habitId: string, date: string) {
  return dayProgressFor(data, habitId, date)?.amount ?? 0;
}

function canLogToday(habit: Habit, date: string, today: string, completion: HabitCompletion | null) {
  if (date !== today) {
    return "Progress can only be changed for today.";
  }
  const kind = occurrenceOnDate(habit, date, completion, today);
  if (kind === "paused") {
    return "This habit is paused.";
  }
  if (kind === "archived") {
    return "This habit is archived.";
  }
  if (kind === "not-scheduled" || kind === "unknown") {
    return "This habit is not scheduled today.";
  }
  return null;
}

export function applyDayProgress(
  data: HabitQuestData,
  habitId: string,
  today: string,
  input: {
    op: "increment" | "decrement" | "set" | "reset";
    amount?: number;
    operationId: string;
    expectedRevision?: number;
    confirm?: "downgrade" | "remove" | null;
  },
): { ok: true; data: HabitQuestData; progress: HabitDayProgress } | { ok: false; error: string; needsConfirm?: "downgrade" | "remove" } {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  const period = trackingForDate(habit, today);
  if (!period) {
    return { ok: false, error: "This habit uses a simple check, not a measured target." };
  }
  const completion = data.completions.find((entry) => entry.habitId === habitId && entry.date === today) ?? null;
  const blocked = canLogToday(habit, today, today, completion);
  if (blocked) {
    return { ok: false, error: blocked };
  }
  const current = dayProgressFor(data, habitId, today);
  const retained = classifyRetainedOperation(current?.operationIds ?? [], input.operationId);
  if (retained === "replay" && current) {
    return { ok: true, data, progress: current };
  }
  if (retained === "stale") {
    return { ok: false, error: "This progress change is too old to retry. Refresh and try again." };
  }
  if (input.expectedRevision !== undefined && (current?.revision ?? 0) !== input.expectedRevision) {
    return { ok: false, error: "This progress changed somewhere else. Refresh and try again." };
  }
  const base = current?.amount ?? 0;
  let nextAmount = base;
  if (input.op === "reset") {
    nextAmount = 0;
  } else if (input.op === "set") {
    nextAmount = finiteInt(input.amount);
  } else if (input.op === "increment") {
    nextAmount = base + (finiteInt(input.amount) || period.step);
  } else {
    nextAmount = base - (finiteInt(input.amount) || period.step);
  }
  if (nextAmount < 0 || !Number.isSafeInteger(nextAmount)) {
    return { ok: false, error: "Progress cannot go below zero." };
  }
  const max = period.kind === "duration" ? DURATION_MAX_SECONDS * 2 : period.kind === "counter" ? COUNTER_MAX * 2 : QUANTITY_MAX_UNITS * QUANTITY_SCALE * 2;
  if (nextAmount > max) {
    return { ok: false, error: "That amount is too large." };
  }
  const eligibility = progressEligibility(nextAmount, period);
  const finish: FinishClass = completion ? (completion.minimum ? "minimum" : "full") : "none";
  if (finish === "full" && eligibility !== "full-eligible") {
    const needs = eligibility === "minimum-eligible" ? "downgrade" : "remove";
    if (input.confirm !== needs) {
      return { ok: false, error: "This change would undo the recorded finish.", needsConfirm: needs };
    }
  }
  if (finish === "minimum" && eligibility !== "minimum-eligible" && eligibility !== "full-eligible") {
    if (input.confirm !== "remove") {
      return { ok: false, error: "This change would undo the recorded finish.", needsConfirm: "remove" };
    }
  }
  let completions = data.completions;
  const mustRemove = Boolean(completion) && (
    (finish === "full" && eligibility !== "full-eligible" && eligibility !== "minimum-eligible") ||
    (finish === "minimum" && eligibility !== "minimum-eligible" && eligibility !== "full-eligible")
  );
  const mustDowngrade = finish === "full" && eligibility === "minimum-eligible";
  if (input.confirm === "remove" && completion && mustRemove) {
    completions = completions.filter((entry) => entry.id !== completion.id);
  } else if (input.confirm === "downgrade" && completion && mustDowngrade) {
    const minimumExp = getMinimumCompletionExp(habit.difficulty);
    completions = completions.map((entry) =>
      entry.id === completion.id
        ? { ...entry, minimum: true, crit: undefined, expEarned: minimumExp }
        : entry,
    );
  }
  const progress: HabitDayProgress = {
    id: current?.id ?? createId("progress"),
    habitId,
    date: today,
    amount: nextAmount,
    trackingPeriodId: current?.trackingPeriodId ?? period.id,
    revision: (current?.revision ?? 0) + 1,
    operationIds: [input.operationId, ...(current?.operationIds ?? [])].filter(Boolean).slice(0, OPERATION_ID_LIMIT),
    updatedAt: new Date().toISOString(),
  };
  const dayProgress = [
    progress,
    ...(data.dayProgress ?? []).filter((entry) => !(entry.habitId === habitId && entry.date === today)),
  ];
  return { ok: true, data: { ...data, dayProgress, completions }, progress };
}

export function completionAllowed(
  data: HabitQuestData,
  habit: Habit,
  today: string,
  minimum: boolean,
) {
  const period = trackingForDate(habit, today);
  if (!period) {
    return { ok: true as const };
  }
  const eligibility = progressEligibility(measuredAmount(data, habit.id, today), period);
  if (minimum) {
    if (period.minimumTarget === null) {
      return { ok: false as const, error: "This habit has no minimum target." };
    }
    if (eligibility !== "minimum-eligible" && eligibility !== "full-eligible") {
      return { ok: false as const, error: "Reach the minimum target before recording that finish." };
    }
    return { ok: true as const };
  }
  if (eligibility !== "full-eligible") {
    return { ok: false as const, error: "Reach the full target before marking it complete." };
  }
  return { ok: true as const };
}

export function applyUpgradeMinimumToFull(
  data: HabitQuestData,
  habitId: string,
  today: string,
): { ok: true; data: HabitQuestData; completion: HabitCompletion } | { ok: false; error: string } {
  const habit = data.habits.find((entry) => entry.id === habitId);
  if (!habit) {
    return { ok: false, error: "Habit not found." };
  }
  const completion = data.completions.find((entry) => entry.habitId === habitId && entry.date === today);
  if (!completion) {
    return { ok: false, error: "Record a minimum finish before upgrading it." };
  }
  if (!completion.minimum) {
    return { ok: true, data, completion };
  }
  const allowed = completionAllowed(data, habit, today, false);
  if (!allowed.ok) {
    return allowed;
  }
  const crit = rollCritForHabit(habitId, today);
  const expEarned = applyCritMultiplier(getDifficultyExp(habit.difficulty), crit);
  const upgraded: HabitCompletion = {
    ...completion,
    minimum: undefined,
    crit: crit || undefined,
    expEarned,
    streakBonusExp: completion.streakBonusExp,
  };
  return {
    ok: true,
    data: {
      ...data,
      completions: data.completions.map((entry) => (entry.id === completion.id ? upgraded : entry)),
    },
    completion: upgraded,
  };
}

export function localDayEndMs(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year!, (month ?? 1) - 1, (day ?? 1) + 1, 0, 0, 0, 0).getTime();
}

export function readTimeZone(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const timeZone = value.trim();
  if (!timeZone || timeZone.length > 80 || /\s/.test(timeZone)) {
    return null;
  }
  return timeZone;
}

function timeZoneOffsetMs(instantMs: number, timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(instantMs));
    const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
    const year = pick("year");
    const month = pick("month");
    const day = pick("day");
    let hour = pick("hour");
    const minute = pick("minute");
    const second = pick("second");
    if (![year, month, day, hour, minute, second].every((value) => Number.isFinite(value))) {
      return null;
    }
    let dayShift = 0;
    if (hour === 24) {
      hour = 0;
      dayShift = 1;
    }
    return Date.UTC(year, month - 1, day + dayShift, hour, minute, second) - instantMs;
  } catch {
    return null;
  }
}

/** UTC instant of the next local midnight in `timeZone`. Null when the zone is not valid. */
export function zonedDayEndMs(dateKey: string, timeZone: string): number | null {
  if (!isDateKey(dateKey)) {
    return null;
  }
  const zone = readTimeZone(timeZone);
  if (!zone) {
    return null;
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  const wallUtc = Date.UTC(year!, (month ?? 1) - 1, (day ?? 1) + 1, 0, 0, 0, 0);
  let utc = wallUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const offset = timeZoneOffsetMs(utc, zone);
    if (offset === null) {
      return null;
    }
    const next = wallUtc - offset;
    if (next === utc) {
      return next;
    }
    utc = next;
  }
  return utc;
}

export function dateKeyInTimeZone(instant: Date, timeZone: string): string | null {
  const zone = readTimeZone(timeZone);
  if (!zone) {
    return null;
  }
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(instant);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    if (!year || !month || !day) {
      return null;
    }
    return `${year}-${month}-${day}`;
  } catch {
    return null;
  }
}

/**
 * One authority per request. A valid timezone authorizes only that zone's today.
 * With no timezone, only this machine's today is allowed. A second zone cannot
 * be combined with the machine date in the same check.
 */
export function occurrenceDateAllowed(dateKey: string, timeZone?: string | null, now = new Date()) {
  if (!isDateKey(dateKey)) {
    return false;
  }
  const zone = timeZone ? readTimeZone(timeZone) : null;
  if (zone) {
    return dateKeyInTimeZone(now, zone) === dateKey;
  }
  return dateKey === getTodayDateKey(now);
}

/** True while some offset from UTC−12 through UTC+14 still calls this date today. */
export function dateIsTodaySomewhere(dateKey: string, now = new Date()) {
  if (!isDateKey(dateKey)) {
    return false;
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  const startUtc = Date.UTC(year!, (month ?? 1) - 1, day ?? 1);
  const windowStart = startUtc - 14 * 60 * 60 * 1000;
  const windowEnd = startUtc + 36 * 60 * 60 * 1000;
  const instant = now.getTime();
  return instant >= windowStart && instant < windowEnd;
}

/** Latest date that already has a finish, measured progress, or a timer. */
export function latestActivityDate(
  data: Pick<HabitQuestData, "completions" | "dayProgress" | "activeTimer">,
) {
  let latest: string | null = null;
  const consider = (date: string | null | undefined) => {
    if (!date || !isDateKey(date)) {
      return;
    }
    if (latest === null || date > latest) {
      latest = date;
    }
  };
  for (const completion of data.completions) {
    consider(completion.date);
  }
  for (const progress of data.dayProgress ?? []) {
    if (progress.amount > 0) {
      consider(progress.date);
    }
  }
  consider(data.activeTimer?.date);
  return latest;
}

/**
 * The save keeps one occurrence timezone. Today is that zone's calendar date.
 * A player who stays in the zone can record the next date at their own midnight.
 * A request timezone cannot move that date east, and it cannot reopen a date
 * before the latest recorded one. The same civil date may relabel the zone.
 * Moving west is kept only when it does not step behind recorded activity.
 */
export function authorizeOccurrence(input: {
  savedZone?: string | null;
  requestedZone?: string | null;
  dateKey: string;
  latestDate?: string | null;
  timerDate?: string | null;
  now?: Date;
}):
  | { ok: true; today: string; zone: string | null; persistZone: string | null }
  | { ok: false; error: string } {
  const now = input.now ?? new Date();
  const requestedRaw = input.requestedZone?.trim() ?? "";
  let requested: string | null = null;
  if (requestedRaw) {
    const zone = readTimeZone(requestedRaw);
    if (!zone || !dateKeyInTimeZone(now, zone)) {
      return { ok: false, error: "That timezone is not recognized." };
    }
    requested = zone;
  }
  const savedRaw = input.savedZone ? readTimeZone(input.savedZone) : null;
  const saved = savedRaw && dateKeyInTimeZone(now, savedRaw) ? savedRaw : null;

  let zone = saved;
  let persistZone: string | null = null;
  if (!zone && requested) {
    zone = requested;
    persistZone = requested;
  } else if (zone && requested && requested !== zone) {
    const savedToday = dateKeyInTimeZone(now, zone);
    const requestedToday = dateKeyInTimeZone(now, requested);
    if (savedToday && requestedToday && requestedToday < savedToday) {
      const latest = input.latestDate ?? null;
      if (!latest || latest <= requestedToday) {
        zone = requested;
        persistZone = requested;
      }
    } else if (savedToday && requestedToday && requestedToday === savedToday) {
      zone = requested;
      persistZone = requested;
    }
  }

  const today = zone ? dateKeyInTimeZone(now, zone) : getTodayDateKey(now);
  if (!today || !isDateKey(input.dateKey)) {
    return { ok: false, error: "Progress can only be changed for today." };
  }
  if (input.dateKey === today) {
    if (input.latestDate && input.dateKey < input.latestDate) {
      return { ok: false, error: "That day is already settled." };
    }
    return { ok: true, today, zone, persistZone };
  }
  if (input.timerDate && input.dateKey === input.timerDate && input.dateKey < today) {
    return { ok: true, today, zone, persistZone };
  }
  if (input.latestDate && input.dateKey < input.latestDate) {
    return { ok: false, error: "That day is already settled." };
  }
  return { ok: false, error: "Progress can only be changed for today." };
}

/**
 * A rewarded day that is still today somewhere blocks a different date.
 * Instant timezone hopping cannot open a second rewarded day. The first day
 * stays the only open day until it has ended even in UTC−12.
 */
export function openOccurrenceConflict(
  data: Pick<HabitQuestData, "completions" | "dayProgress" | "activeTimer">,
  dateKey: string,
  now = new Date(),
) {
  const dates = new Set<string>();
  for (const completion of data.completions) {
    if (completion.date !== dateKey) {
      dates.add(completion.date);
    }
  }
  for (const progress of data.dayProgress ?? []) {
    if (progress.date !== dateKey && progress.amount > 0) {
      dates.add(progress.date);
    }
  }
  if (data.activeTimer && data.activeTimer.date !== dateKey) {
    dates.add(data.activeTimer.date);
  }
  for (const date of dates) {
    if (dateIsTodaySomewhere(date, now)) {
      return "Another day is still open. Finish that day before recording a different one.";
    }
  }
  return null;
}

function sessionDayEndMs(session: HabitTimerSession) {
  if (session.timeZone) {
    const zoned = zonedDayEndMs(session.date, session.timeZone);
    if (zoned !== null) {
      return zoned;
    }
  }
  return localDayEndMs(session.date);
}

export function timerElapsedSeconds(session: HabitTimerSession, nowIso: string) {
  const cap = sessionDayEndMs(session);
  const now = Date.parse(nowIso);
  if (!Number.isFinite(now)) {
    return { seconds: session.accumulatedSeconds, capped: false, invalid: true };
  }
  if (session.status !== "running" || !session.runningSince) {
    return { seconds: session.accumulatedSeconds, capped: now >= cap, invalid: false };
  }
  const start = Date.parse(session.runningSince);
  if (!Number.isFinite(start)) {
    return { seconds: session.accumulatedSeconds, capped: false, invalid: true };
  }
  const end = Math.min(now, cap);
  const delta = end > start ? Math.floor((end - start) / 1000) : 0;
  const seconds = Math.min(session.accumulatedSeconds + delta, DURATION_MAX_SECONDS);
  return { seconds, capped: now >= cap, invalid: false };
}

export type TimerCommand =
  | { type: "start"; habitId: string; now: string; replace?: "save" | "cancel"; timeZone?: string }
  | { type: "pause"; now: string }
  | { type: "resume"; now: string }
  | { type: "stop"; now: string; operationId: string }
  | { type: "cancel" };

export function applyTimerCommand(
  data: HabitQuestData,
  today: string,
  command: TimerCommand,
): { ok: true; data: HabitQuestData } | { ok: false; error: string; needsReplace?: boolean } {
  const current = data.activeTimer ?? null;
  if (command.type === "cancel") {
    return { ok: true, data: { ...data, activeTimer: null } };
  }
  if (command.type === "start") {
    const habit = data.habits.find((entry) => entry.id === command.habitId);
    if (!habit) {
      return { ok: false, error: "Habit not found." };
    }
    const period = trackingForDate(habit, today);
    if (!period || period.kind !== "duration") {
      return { ok: false, error: "Only a duration habit can run a timer." };
    }
    const completion = data.completions.find((entry) => entry.habitId === habit.id && entry.date === today) ?? null;
    const blocked = canLogToday(habit, today, today, completion);
    if (blocked) {
      return { ok: false, error: blocked };
    }
    if (current && current.habitId !== command.habitId) {
      if (!command.replace) {
        return { ok: false, error: "Another timer is still open.", needsReplace: true };
      }
      const cleared = command.replace === "cancel"
        ? { ok: true as const, data: { ...data, activeTimer: null } }
        : applyTimerCommand(data, today, { type: "stop", now: command.now, operationId: `switch-${current.id}` });
      if (!cleared.ok) {
        return cleared;
      }
      return applyTimerCommand(cleared.data, today, { type: "start", habitId: command.habitId, now: command.now });
    }
    if (current && current.habitId === command.habitId && current.status === "running") {
      return { ok: true, data };
    }
    const timeZone = readTimeZone(command.timeZone) ?? current?.timeZone ?? null;
    const session: HabitTimerSession = current && current.habitId === command.habitId
      ? {
          ...current,
          status: "running",
          runningSince: command.now,
          revision: current.revision + 1,
          ...(timeZone && zonedDayEndMs(today, timeZone) !== null ? { timeZone } : {}),
        }
      : {
          id: createId("timer"),
          habitId: command.habitId,
          date: today,
          status: "running",
          runningSince: command.now,
          accumulatedSeconds: 0,
          revision: 1,
          ...(timeZone && zonedDayEndMs(today, timeZone) !== null ? { timeZone } : {}),
        };
    return { ok: true, data: { ...data, activeTimer: session } };
  }
  if (!current) {
    return { ok: false, error: "No timer is running." };
  }
  const elapsed = timerElapsedSeconds(current, command.now);
  if (elapsed.invalid) {
    return { ok: false, error: "The timer time is not valid." };
  }
  if (command.type === "pause" || command.type === "resume") {
    if (command.type === "pause" && current.status === "paused") {
      return { ok: true, data };
    }
    if (command.type === "resume" && current.status === "running") {
      return { ok: true, data };
    }
    if (command.type === "resume" && current.date !== today) {
      return { ok: false, error: "This timer belongs to an earlier day. Save or cancel it." };
    }
    const session: HabitTimerSession = {
      ...current,
      status: command.type === "pause" || elapsed.capped ? "paused" : "running",
      runningSince: command.type === "resume" && !elapsed.capped ? command.now : null,
      accumulatedSeconds: elapsed.seconds,
      revision: current.revision + 1,
    };
    return { ok: true, data: { ...data, activeTimer: session } };
  }
  const paused: HabitTimerSession = {
    ...current,
    status: "paused",
    runningSince: null,
    accumulatedSeconds: elapsed.seconds,
  };
  const withTimer = { ...data, activeTimer: paused };
  const saved = applyDayProgress(withTimer, current.habitId, current.date === today ? today : current.date, {
    op: "increment",
    amount: elapsed.seconds,
    operationId: command.operationId,
  });
  if (!saved.ok && current.date !== today) {
    const historical = addHistoricalMeasure(withTimer, current, elapsed.seconds, command.operationId);
    return { ok: true, data: { ...historical, activeTimer: null } };
  }
  if (!saved.ok) {
    return saved;
  }
  return { ok: true, data: { ...saved.data, activeTimer: null } };
}

function addHistoricalMeasure(
  data: HabitQuestData,
  session: HabitTimerSession,
  seconds: number,
  operationId: string,
) {
  const current = dayProgressFor(data, session.habitId, session.date);
  const retained = classifyRetainedOperation(current?.operationIds ?? [], operationId);
  if (retained !== "fresh") {
    return data;
  }
  const habit = data.habits.find((entry) => entry.id === session.habitId);
  const period = habit ? trackingForDate(habit, session.date) : null;
  const progress: HabitDayProgress = {
    id: current?.id ?? createId("progress"),
    habitId: session.habitId,
    date: session.date,
    amount: (current?.amount ?? 0) + seconds,
    trackingPeriodId: current?.trackingPeriodId ?? period?.id ?? session.id,
    revision: (current?.revision ?? 0) + 1,
    operationIds: [operationId, ...(current?.operationIds ?? [])].slice(0, OPERATION_ID_LIMIT),
    updatedAt: new Date().toISOString(),
  };
  return {
    ...data,
    dayProgress: [
      progress,
      ...(data.dayProgress ?? []).filter((entry) => !(entry.habitId === session.habitId && entry.date === session.date)),
    ],
  };
}

export function trackingChangeStartsOn(habit: Habit, today: string, data: HabitQuestData) {
  const hasActivity = Boolean(
    dayProgressFor(data, habit.id, today) ||
      data.completions.some((entry) => entry.habitId === habit.id && entry.date === today) ||
      (data.activeTimer?.habitId === habit.id && data.activeTimer.date === today),
  );
  return hasActivity ? shiftDateKey(today, 1) : today;
}

export function sameTracking(
  left: Pick<HabitTrackingPeriod, "kind" | "fullTarget" | "minimumTarget" | "unit" | "step"> | null,
  right: Pick<HabitTrackingPeriod, "kind" | "fullTarget" | "minimumTarget" | "unit" | "step"> | null,
) {
  if (!left && !right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  return left.kind === right.kind
    && left.fullTarget === right.fullTarget
    && left.minimumTarget === right.minimumTarget
    && left.unit === right.unit
    && left.step === right.step;
}

export function withTrackingPeriod(
  habit: Habit,
  period: Omit<HabitTrackingPeriod, "id" | "effectiveFrom">,
  effectiveFrom: string,
) {
  const periods = normalizeTrackingPeriods(habit.trackingPeriods);
  const current = [...periods].reverse().find((entry) => entry.effectiveFrom <= effectiveFrom) ?? null;
  const nextShape = period.kind === "simple" ? null : period;
  const currentShape = !current || current.kind === "simple" ? null : current;
  if (sameTracking(currentShape, nextShape)) {
    return periods;
  }
  if (period.kind === "simple" && !currentShape) {
    return periods;
  }
  const sameDay = periods.find((entry) => entry.effectiveFrom === effectiveFrom);
  const next: HabitTrackingPeriod = {
    id: sameDay?.id ?? createId("track"),
    effectiveFrom,
    ...period,
  };
  return [...periods.filter((entry) => entry.effectiveFrom !== effectiveFrom), next].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom),
  );
}

export function timerBlocksLifecycle(data: HabitQuestData, habitId: string) {
  return data.activeTimer?.habitId === habitId;
}
