import { describeHabitDay, inclusiveDateSpan, isDateKey, shiftDateKey } from "./habit-lifecycle";
import { formatTrackedAmount, trackingForDate } from "./habit-tracking";
import type {
  Habit,
  HabitCompletion,
  HabitQuestData,
  PersonalChallenge,
  PersonalChallengeKind,
} from "./types";
import { createId } from "./utils";

/**
 * Personal challenges are separate from official weekly and monthly challenges.
 * Official challenges keep their payouts. A personal challenge never pays
 * character EXP, coins, mastery EXP, season XP, or pet progress.
 *
 * Source of truth is the habit record: completions and day progress.
 * The challenge row stores the definition and, after the period ends, a
 * frozen result. It does not store a second live counter.
 */

export const PERSONAL_CHALLENGE_LIMITS = {
  nameMin: 1,
  nameMax: 80,
  descriptionMax: 300,
  maxHabits: 10,
  maxOpen: 5,
  minDays: 1,
  maxDays: 90,
  maxStartLeadDays: 90,
  consistencyMinDays: 5,
  consistencyMinSample: 5,
  maxCountTarget: 10_000,
  maxQuantityThousandths: 100_000_000,
  maxCounterTarget: 1_000_000,
  maxDurationSeconds: 90 * 24 * 60 * 60,
  historyLimit: 30,
} as const;

export const PERSONAL_CHALLENGE_KINDS: readonly PersonalChallengeKind[] = [
  "completion",
  "full-finish",
  "quantity",
  "counter",
  "duration",
  "group",
  "consistency",
  "streak",
];

export const PERSONAL_CHALLENGE_TEMPLATES = [
  {
    key: "scholar",
    name: "Scholar's Journey",
    kind: "quantity" as const,
    unit: "pages",
    badge: "Scholar",
    days: 7,
  },
  {
    key: "warrior",
    name: "Warrior's Discipline",
    kind: "counter" as const,
    unit: "reps",
    badge: "Disciplined Warrior",
    days: 14,
  },
  {
    key: "focus",
    name: "Master of Focus",
    kind: "duration" as const,
    unit: "seconds",
    badge: "Focused Adventurer",
    days: 30,
  },
  {
    key: "resolve",
    name: "Unbreakable Resolve",
    kind: "completion" as const,
    unit: "",
    badge: "Unbreakable Resolve",
    days: 14,
  },
  {
    key: "path",
    name: "Path to Mastery",
    kind: "full-finish" as const,
    unit: "",
    badge: "Path to Mastery",
    days: 30,
  },
  {
    key: "balanced",
    name: "Balanced Adventurer",
    kind: "group" as const,
    unit: "",
    badge: "Balanced Adventurer",
    days: 14,
  },
] as const;

export interface PersonalChallengeDraft {
  id?: string;
  name: string;
  description?: string;
  kind: PersonalChallengeKind;
  habitIds: string[];
  target: number;
  unit?: string;
  startDate: string;
  endDate: string;
  templateKey?: string | null;
  expectedRevision?: number;
}

export interface PersonalChallengeContribution {
  date: string;
  habitId: string;
  amount: number;
}

export interface PersonalChallengeScore {
  progress: number;
  target: number;
  status: "scheduled" | "active" | "reached" | "completed" | "expired" | "cancelled";
  /** Eligible occurrences for a consistency challenge. Null for other kinds. */
  eligible: number | null;
  /** Ongoing eligible run. Set for streak challenges. Success uses `progress`, the best run. */
  currentRun: number | null;
  met: boolean;
  notice: string | null;
  notices: string[];
  contributions: PersonalChallengeContribution[];
}

const MEASURED_KINDS = new Set<PersonalChallengeKind>(["quantity", "counter", "duration"]);

export function listPersonalChallenges(data: Pick<HabitQuestData, "personalChallenges">) {
  return data.personalChallenges ?? [];
}

export function normalizePersonalChallenges(value: unknown): PersonalChallenge[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const challenges: PersonalChallenge[] = [];
  for (const entry of value) {
    const challenge = coercePersonalChallenge(entry);
    if (!challenge || seen.has(challenge.id)) {
      continue;
    }
    seen.add(challenge.id);
    challenges.push(challenge);
  }
  return challenges;
}

export function mergePersonalChallengeLists(
  cloudList: PersonalChallenge[] | undefined,
  localList: PersonalChallenge[] | undefined,
) {
  const cloud = cloudList ?? [];
  const local = localList ?? [];
  if (local.length === 0) {
    return { rows: cloud, changed: false };
  }
  const byId = new Map(cloud.map((entry) => [entry.id, entry]));
  for (const entry of local) {
    const existing = byId.get(entry.id);
    if (
      !existing ||
      entry.revision > existing.revision ||
      (entry.revision === existing.revision && entry.updatedAt > existing.updatedAt)
    ) {
      byId.set(entry.id, entry);
    }
  }
  const rows = [...byId.values()];
  const changed = JSON.stringify(rows) !== JSON.stringify(cloud);
  return { rows, changed };
}

export function applyCreatePersonalChallenge(
  data: HabitQuestData,
  draft: PersonalChallengeDraft,
  nowIso: string,
  today: string,
): { ok: true; data: HabitQuestData; challenge: PersonalChallenge } | { ok: false; error: string } {
  const existing = listPersonalChallenges(data).find((entry) => entry.id === draft.id);
  if (existing && draft.id) {
    return { ok: true, data, challenge: existing };
  }
  const settled = settlePersonalChallenges(data, today, nowIso);
  const validated = validatePersonalChallengeDraft(settled.data, draft, today, null);
  if (!validated.ok) {
    return validated;
  }
  const challenge: PersonalChallenge = {
    ...validated.challenge,
    id: draft.id && isChallengeId(draft.id) ? draft.id : createId("pc"),
    createdAt: nowIso,
    updatedAt: nowIso,
    cancelledAt: null,
    settledAt: null,
    settledProgress: null,
    settledOutcome: null,
    revision: 1,
  };
  return {
    ok: true,
    challenge,
    data: {
      ...settled.data,
      personalChallenges: [...listPersonalChallenges(settled.data), challenge],
    },
  };
}

export function applyEditPersonalChallenge(
  data: HabitQuestData,
  challengeId: string,
  draft: PersonalChallengeDraft,
  nowIso: string,
  today: string,
): { ok: true; data: HabitQuestData; challenge: PersonalChallenge } | { ok: false; error: string } {
  const settled = settlePersonalChallenges(data, today, nowIso);
  const current = listPersonalChallenges(settled.data).find((entry) => entry.id === challengeId);
  if (!current) {
    return { ok: false, error: "That challenge was not found." };
  }
  if (current.cancelledAt || current.settledAt) {
    return { ok: false, error: "A settled challenge cannot be changed." };
  }
  if (
    draft.expectedRevision !== undefined &&
    draft.expectedRevision !== current.revision
  ) {
    return { ok: false, error: "This challenge changed somewhere else. Refresh and try again." };
  }
  const started = today >= current.startDate;
  if (started && scoringFieldsChanged(current, draft)) {
    return {
      ok: false,
      error: "The goal is locked once the challenge has started. You can still rename it, or cancel it and create another.",
    };
  }
  const nextDraft: PersonalChallengeDraft = started
    ? {
        ...draft,
        kind: current.kind,
        habitIds: current.habitIds,
        target: current.target,
        unit: current.unit,
        startDate: current.startDate,
        endDate: current.endDate,
        templateKey: current.templateKey,
      }
    : draft;
  const validated = validatePersonalChallengeDraft(settled.data, nextDraft, today, current);
  if (!validated.ok) {
    return validated;
  }
  const challenge: PersonalChallenge = {
    ...current,
    ...validated.challenge,
    id: current.id,
    createdAt: current.createdAt,
    updatedAt: nowIso,
    cancelledAt: null,
    settledAt: null,
    settledProgress: null,
    settledOutcome: null,
    revision: current.revision + 1,
  };
  return {
    ok: true,
    challenge,
    data: {
      ...settled.data,
      personalChallenges: listPersonalChallenges(settled.data).map((entry) =>
        entry.id === challenge.id ? challenge : entry,
      ),
    },
  };
}

export function applyCancelPersonalChallenge(
  data: HabitQuestData,
  challengeId: string,
  nowIso: string,
  today: string,
  expectedRevision?: number,
): { ok: true; data: HabitQuestData; challenge: PersonalChallenge } | { ok: false; error: string } {
  const settled = settlePersonalChallenges(data, today, nowIso);
  const current = listPersonalChallenges(settled.data).find((entry) => entry.id === challengeId);
  if (!current) {
    return { ok: false, error: "That challenge was not found." };
  }
  if (current.cancelledAt) {
    return { ok: true, data: settled.data, challenge: current };
  }
  if (current.settledAt) {
    return { ok: false, error: "A settled challenge cannot be cancelled." };
  }
  if (expectedRevision !== undefined && expectedRevision !== current.revision) {
    return { ok: false, error: "This challenge changed somewhere else. Refresh and try again." };
  }
  const challenge: PersonalChallenge = {
    ...current,
    cancelledAt: nowIso,
    updatedAt: nowIso,
    revision: current.revision + 1,
  };
  return {
    ok: true,
    challenge,
    data: {
      ...settled.data,
      personalChallenges: listPersonalChallenges(settled.data).map((entry) =>
        entry.id === challenge.id ? challenge : entry,
      ),
    },
  };
}

export function settlePersonalChallenges(data: HabitQuestData, today: string, nowIso: string) {
  if (!isDateKey(today)) {
    return { data, changed: false };
  }
  let changed = false;
  const challenges = listPersonalChallenges(data).map((challenge) => {
    if (challenge.cancelledAt || challenge.settledAt || today <= challenge.endDate) {
      return challenge;
    }
    const score = scorePersonalChallenge(data, challenge, shiftDateKey(challenge.endDate, 1));
    changed = true;
    return {
      ...challenge,
      settledAt: nowIso,
      settledProgress: score.progress,
      settledOutcome: score.met ? ("completed" as const) : ("expired" as const),
      updatedAt: nowIso,
      revision: challenge.revision + 1,
    };
  });
  if (!changed) {
    return { data, changed: false };
  }
  return { data: { ...data, personalChallenges: challenges }, changed: true };
}

export function scorePersonalChallenge(
  data: HabitQuestData,
  challenge: PersonalChallenge,
  today: string,
): PersonalChallengeScore {
  const notices: string[] = [];
  if (challenge.cancelledAt) {
    return frozenScore(challenge, "cancelled", notices);
  }
  if (challenge.settledAt) {
    const status = challenge.settledOutcome === "completed" ? "completed" : "expired";
    return {
      progress: challenge.settledProgress ?? 0,
      target: challenge.target,
      status,
      eligible: null,
      currentRun: null,
      met: status === "completed",
      notice: null,
      notices,
      contributions: [],
    };
  }
  if (!isDateKey(today) || !isDateKey(challenge.startDate) || today < challenge.startDate) {
    return {
      progress: 0,
      target: challenge.target,
      status: "scheduled",
      eligible: challenge.kind === "consistency" ? 0 : null,
      currentRun: challenge.kind === "streak" ? 0 : null,
      met: false,
      notice: null,
      notices,
      contributions: [],
    };
  }
  const scored = scoreOpenChallenge(data, challenge, today, notices);
  const met = scored.met;
  let status: PersonalChallengeScore["status"] = met ? "reached" : "active";
  if (today > challenge.endDate) {
    status = met ? "completed" : "expired";
  }
  return {
    progress: scored.progress,
    target: challenge.target,
    status,
    eligible: scored.eligible,
    currentRun: scored.currentRun,
    met,
    notice: notices[0] ?? null,
    notices,
    contributions: scored.contributions,
  };
}

export function personalChallengeHistory(
  data: HabitQuestData,
  today: string,
  limit = PERSONAL_CHALLENGE_LIMITS.historyLimit,
) {
  const cap = Math.max(1, Math.min(100, Math.floor(limit) || PERSONAL_CHALLENGE_LIMITS.historyLimit));
  return listPersonalChallenges(data)
    .map((challenge) => ({ challenge, score: scorePersonalChallenge(data, challenge, today) }))
    .filter(({ score }) => score.status === "completed" || score.status === "expired" || score.status === "cancelled")
    .sort((a, b) => {
      const aWhen = a.challenge.settledAt ?? a.challenge.cancelledAt ?? a.challenge.updatedAt;
      const bWhen = b.challenge.settledAt ?? b.challenge.cancelledAt ?? b.challenge.updatedAt;
      return bWhen.localeCompare(aWhen);
    })
    .slice(0, cap);
}

export function personalChallengeRecognition(
  challenges: readonly PersonalChallenge[],
  challenge: PersonalChallenge,
) {
  const labels: string[] = [];
  const template = PERSONAL_CHALLENGE_TEMPLATES.find((entry) => entry.key === challenge.templateKey);
  if (template) {
    labels.push(template.badge);
  }
  const completed = challenges
    .filter((entry) => entry.settledOutcome === "completed" && entry.settledAt)
    .sort((a, b) => (a.settledAt ?? "").localeCompare(b.settledAt ?? ""));
  if (challenge.settledOutcome === "completed" && completed[0]?.id === challenge.id) {
    labels.push("First Personal Challenge");
  }
  if (
    challenge.settledOutcome === "completed" &&
    completed.length >= 5 &&
    completed[4]?.id === challenge.id
  ) {
    labels.push("Challenge Veteran");
  }
  return labels;
}

export function formatPersonalAmount(kind: PersonalChallengeKind, amount: number, unit: string) {
  const safe = Math.max(0, Math.trunc(amount) || 0);
  if (kind === "quantity") {
    return joinUnit(formatTrackedAmount("quantity", safe), unit);
  }
  if (kind === "counter") {
    return joinUnit(formatTrackedAmount("counter", safe), unit);
  }
  if (kind === "duration") {
    return formatTrackedAmount("duration", safe);
  }
  if (kind === "consistency") {
    return `${safe}%`;
  }
  if (kind === "streak") {
    return `${safe} in a row`;
  }
  return String(safe);
}

export function personalChallengeDailyAverage(challenge: Pick<PersonalChallenge, "kind" | "target" | "startDate" | "endDate" | "unit">) {
  if (challenge.kind === "consistency" || challenge.kind === "streak") {
    return null;
  }
  const days = inclusiveDateSpan(challenge.startDate, challenge.endDate);
  if (!days) {
    return null;
  }
  if (challenge.target < days) {
    return "Any day in this period can count. This does not change the habit target.";
  }
  const perDay = Math.ceil(challenge.target / days);
  return `About ${formatPersonalAmount(challenge.kind, perDay, challenge.unit)} a day. This does not change the habit target.`;
}

export function personalChallengePace(
  challenge: Pick<PersonalChallenge, "kind" | "target" | "startDate" | "endDate" | "unit">,
  progress: number,
  today: string,
) {
  if (challenge.kind === "consistency" || challenge.kind === "streak") {
    return null;
  }
  if (!isDateKey(today) || today < challenge.startDate || today > challenge.endDate) {
    return null;
  }
  const remaining = challenge.target - Math.max(0, Math.trunc(progress));
  if (remaining <= 0) {
    return null;
  }
  const days = inclusiveDateSpan(today, challenge.endDate);
  if (!days) {
    return null;
  }
  const perDay = Math.ceil(remaining / days);
  if (perDay <= 1 && remaining < days) {
    return null;
  }
  return `About ${formatPersonalAmount(challenge.kind, perDay, challenge.unit)} a day from here. This does not change the habit target.`;
}

export function scheduledOpportunityCount(habit: Habit, startDate: string, endDate: string) {
  if (!isDateKey(startDate) || !isDateKey(endDate) || startDate > endDate) {
    return 0;
  }
  const clock = shiftDateKey(endDate, 1);
  let count = 0;
  let guard = 0;
  for (let date = startDate; date <= endDate && guard < 120; guard += 1) {
    const facts = describeHabitDay(habit, date, null, clock);
    if (facts.consistency === "completed" || facts.consistency === "missed") {
      count += 1;
    }
    const next = shiftDateKey(date, 1);
    if (next <= date) {
      break;
    }
    date = next;
  }
  return count;
}

export function acceptSyncedPersonalChallenges(input: {
  existing: PersonalChallenge[];
  incoming: unknown;
  habits: Habit[];
  today: string;
  initialSeed: boolean;
}) {
  const incomingRows = normalizePersonalChallenges(input.incoming);
  if (input.initialSeed) {
    return seedPersonalChallenges(incomingRows, input.habits);
  }
  if (incomingRows.length === 0) {
    return input.existing;
  }
  const habits = input.habits;
  const byId = new Map(input.existing.map((entry) => [entry.id, entry]));
  const result = input.existing.map((entry) => ({ ...entry }));
  for (const row of incomingRows) {
    const current = byId.get(row.id);
    if (!current) {
      const created = acceptNewSyncedChallenge(result, row, habits, input.today);
      if (created) {
        result.push(created);
        byId.set(created.id, created);
      }
      continue;
    }
    if (current.settledAt || current.cancelledAt) {
      continue;
    }
    const index = result.findIndex((entry) => entry.id === current.id);
    if (index < 0) {
      continue;
    }
    if (input.today >= current.startDate) {
      const renamed = renameOnly(current, row);
      if (renamed) {
        result[index] = renamed;
      }
      continue;
    }
    const edited = acceptScheduledEdit(result, current, row, habits, input.today);
    if (edited) {
      result[index] = edited;
    }
  }
  return result;
}

export function validatePersonalChallengeDraft(
  data: HabitQuestData,
  draft: PersonalChallengeDraft,
  today: string,
  editing: PersonalChallenge | null,
): { ok: true; challenge: Omit<PersonalChallenge, "id" | "createdAt" | "updatedAt" | "cancelledAt" | "settledAt" | "settledProgress" | "settledOutcome" | "revision"> } | { ok: false; error: string } {
  if (!isDateKey(today)) {
    return { ok: false, error: "Today is not a valid date." };
  }
  if (!PERSONAL_CHALLENGE_KINDS.includes(draft.kind)) {
    return { ok: false, error: "That challenge type is not supported." };
  }
  const name = typeof draft.name === "string" ? draft.name.trim() : "";
  if (name.length < PERSONAL_CHALLENGE_LIMITS.nameMin || name.length > PERSONAL_CHALLENGE_LIMITS.nameMax) {
    return { ok: false, error: "Name must be 1 to 80 characters." };
  }
  const description = typeof draft.description === "string" ? draft.description.trim() : "";
  if (description.length > PERSONAL_CHALLENGE_LIMITS.descriptionMax) {
    return { ok: false, error: "Description must be 300 characters or less." };
  }
  if (!isDateKey(draft.startDate) || !isDateKey(draft.endDate) || draft.startDate > draft.endDate) {
    return { ok: false, error: "Use a valid start and end date." };
  }
  if (draft.startDate < today) {
    return { ok: false, error: "A challenge cannot start before today." };
  }
  const lead = inclusiveDateSpan(today, draft.startDate);
  if (lead === null || lead - 1 > PERSONAL_CHALLENGE_LIMITS.maxStartLeadDays) {
    return { ok: false, error: "Start the challenge within the next 90 days." };
  }
  const days = inclusiveDateSpan(draft.startDate, draft.endDate);
  if (days === null || days < PERSONAL_CHALLENGE_LIMITS.minDays || days > PERSONAL_CHALLENGE_LIMITS.maxDays) {
    return { ok: false, error: "A challenge lasts from 1 to 90 days." };
  }
  if (draft.kind === "consistency" && days < PERSONAL_CHALLENGE_LIMITS.consistencyMinDays) {
    return { ok: false, error: "A consistency challenge needs at least 5 days." };
  }
  const habitIds = normalizeHabitIds(draft.habitIds);
  if (!habitIds) {
    return { ok: false, error: "Choose each habit once." };
  }
  const habitError = habitCountError(draft.kind, habitIds.length);
  if (habitError) {
    return { ok: false, error: habitError };
  }
  const habits: Habit[] = [];
  for (const habitId of habitIds) {
    const habit = data.habits.find((entry) => entry.id === habitId);
    if (!habit) {
      return { ok: false, error: "That habit is not on this save." };
    }
    habits.push(habit);
  }
  const targetError = targetErrorFor(draft.kind, draft.target, days);
  if (targetError) {
    return { ok: false, error: targetError };
  }
  const unit = measurementUnit(draft, habits);
  if (!unit.ok) {
    return unit;
  }
  const open = listPersonalChallenges(data).filter(
    (entry) => !entry.cancelledAt && !entry.settledAt && entry.id !== editing?.id,
  );
  if (!editing && open.length >= PERSONAL_CHALLENGE_LIMITS.maxOpen) {
    return { ok: false, error: "Five personal challenges can be open at once." };
  }
  const templateKey = draft.templateKey ?? null;
  if (templateKey && !PERSONAL_CHALLENGE_TEMPLATES.some((entry) => entry.key === templateKey)) {
    return { ok: false, error: "That template is not available." };
  }
  return {
    ok: true,
    challenge: {
      name,
      description,
      kind: draft.kind,
      habitIds,
      target: Math.trunc(draft.target),
      unit: unit.unit,
      startDate: draft.startDate,
      endDate: draft.endDate,
      habitLabels: habits.map((habit) => ({ id: habit.id, title: habit.title })),
      templateKey,
    },
  };
}

function scoreOpenChallenge(
  data: HabitQuestData,
  challenge: PersonalChallenge,
  today: string,
  notices: string[],
) {
  const windowEnd = today < challenge.endDate ? today : challenge.endDate;
  const clock = today > challenge.endDate ? shiftDateKey(challenge.endDate, 1) : today;
  const contributions: PersonalChallengeContribution[] = [];
  for (const habitId of challenge.habitIds) {
    if (!data.habits.some((habit) => habit.id === habitId)) {
      const label = challenge.habitLabels.find((entry) => entry.id === habitId)?.title ?? "A linked habit";
      notices.push(`${label} is no longer on this save. Earlier recorded activity still counts when the record remains.`);
    } else {
      const habit = data.habits.find((entry) => entry.id === habitId)!;
      const archived = describeHabitDay(habit, windowEnd, null, clock);
      if (archived.context === "archived") {
        notices.push(`${habit.title} is archived. New activity waits until it is restored.`);
      }
    }
  }
  if (challenge.kind === "consistency") {
    return scoreConsistency(data, challenge, windowEnd, clock, contributions, notices);
  }
  if (challenge.kind === "streak") {
    return scoreStreak(data, challenge, windowEnd, clock, contributions);
  }
  if (MEASURED_KINDS.has(challenge.kind)) {
    return scoreMeasured(data, challenge, windowEnd, contributions, notices);
  }
  return scoreCompletions(data, challenge, windowEnd, contributions);
}

function scoreCompletions(
  data: HabitQuestData,
  challenge: PersonalChallenge,
  windowEnd: string,
  contributions: PersonalChallengeContribution[],
) {
  const seen = new Set<string>();
  let progress = 0;
  for (const completion of data.completions) {
    if (!challenge.habitIds.includes(completion.habitId)) {
      continue;
    }
    if (completion.date < challenge.startDate || completion.date > windowEnd) {
      continue;
    }
    const key = `${completion.habitId}:${completion.date}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (challenge.kind === "full-finish" && completion.minimum === true) {
      continue;
    }
    progress += 1;
    contributions.push({ date: completion.date, habitId: completion.habitId, amount: 1 });
  }
  return { progress, met: progress >= challenge.target, eligible: null, currentRun: null, contributions };
}

function scoreMeasured(
  data: HabitQuestData,
  challenge: PersonalChallenge,
  windowEnd: string,
  contributions: PersonalChallengeContribution[],
  notices: string[],
) {
  let progress = 0;
  let incompatible = false;
  const expected = challenge.kind === "quantity" ? "quantity" : challenge.kind === "counter" ? "counter" : "duration";
  for (const habitId of challenge.habitIds) {
    const habit = data.habits.find((entry) => entry.id === habitId);
    for (const row of data.dayProgress ?? []) {
      if (row.habitId !== habitId || row.date < challenge.startDate || row.date > windowEnd || row.amount <= 0) {
        continue;
      }
      const period = habit ? trackingForDate(habit, row.date) : null;
      const kindMatches = period?.kind === expected;
      const unitMatches = expected === "duration" || period?.unit === challenge.unit;
      if (!kindMatches || !unitMatches) {
        incompatible = true;
        continue;
      }
      progress += row.amount;
      contributions.push({ date: row.date, habitId, amount: row.amount });
    }
    if (habit) {
      const current = trackingForDate(habit, windowEnd);
      const currentMismatch =
        !current ||
        current.kind !== expected ||
        (expected !== "duration" && current.unit !== challenge.unit);
      if (currentMismatch) {
        notices.push(`${habit.title} no longer uses this challenge's measurement. New activity in a different unit is left out.`);
      }
    }
  }
  if (incompatible) {
    notices.push("Some recorded activity uses a different unit and was left out.");
  }
  return { progress, met: progress >= challenge.target, eligible: null, currentRun: null, contributions };
}

function scoreConsistency(
  data: HabitQuestData,
  challenge: PersonalChallenge,
  windowEnd: string,
  clock: string,
  contributions: PersonalChallengeContribution[],
  notices: string[],
) {
  const habit = data.habits.find((entry) => entry.id === challenge.habitIds[0]);
  if (!habit) {
    return { progress: 0, met: false, eligible: 0, currentRun: null, contributions };
  }
  let completed = 0;
  let missed = 0;
  let guard = 0;
  for (let date = challenge.startDate; date <= windowEnd && guard < 120; guard += 1) {
    const facts = describeHabitDay(habit, date, completionOn(data.completions, habit.id, date), clock);
    if (facts.consistency === "completed") {
      completed += 1;
      contributions.push({ date, habitId: habit.id, amount: 1 });
    } else if (facts.consistency === "missed") {
      missed += 1;
    }
    const next = shiftDateKey(date, 1);
    if (next <= date) {
      break;
    }
    date = next;
  }
  const eligible = completed + missed;
  const progress = eligible === 0 ? 0 : Math.round((completed / eligible) * 100);
  if (eligible < PERSONAL_CHALLENGE_LIMITS.consistencyMinSample) {
    notices.push(`Consistency needs at least ${PERSONAL_CHALLENGE_LIMITS.consistencyMinSample} eligible days before it can succeed.`);
  }
  const met =
    eligible >= PERSONAL_CHALLENGE_LIMITS.consistencyMinSample &&
    completed * 100 >= challenge.target * eligible;
  return { progress, met, eligible, currentRun: null, contributions };
}

function scoreStreak(
  data: HabitQuestData,
  challenge: PersonalChallenge,
  windowEnd: string,
  clock: string,
  contributions: PersonalChallengeContribution[],
) {
  const habit = data.habits.find((entry) => entry.id === challenge.habitIds[0]);
  if (!habit) {
    return { progress: 0, met: false, eligible: null, currentRun: 0, contributions };
  }
  let best = 0;
  let running = 0;
  let guard = 0;
  for (let date = challenge.startDate; date <= windowEnd && guard < 120; guard += 1) {
    const effect = describeHabitDay(
      habit,
      date,
      completionOn(data.completions, habit.id, date),
      clock,
    ).streak;
    if (effect === "count") {
      running += 1;
      best = Math.max(best, running);
      contributions.push({ date, habitId: habit.id, amount: 1 });
    } else if (effect === "break") {
      running = 0;
    }
    const next = shiftDateKey(date, 1);
    if (next <= date) {
      break;
    }
    date = next;
  }
  return { progress: best, met: best >= challenge.target, eligible: null, currentRun: running, contributions };
}

function frozenScore(
  challenge: PersonalChallenge,
  status: PersonalChallengeScore["status"],
  notices: string[],
): PersonalChallengeScore {
  const progress = challenge.settledProgress ?? 0;
  return {
    progress,
    target: challenge.target,
    status,
    eligible: null,
    currentRun: null,
    met: status === "completed",
    notice: null,
    notices,
    contributions: [],
  };
}

function completionOn(completions: HabitCompletion[], habitId: string, date: string) {
  return completions.find((entry) => entry.habitId === habitId && entry.date === date) ?? null;
}

function scoringFieldsChanged(current: PersonalChallenge, draft: PersonalChallengeDraft) {
  const habitIds = normalizeHabitIds(draft.habitIds) ?? [];
  return (
    draft.kind !== current.kind ||
    draft.target !== current.target ||
    (draft.unit ?? "").trim() !== current.unit ||
    draft.startDate !== current.startDate ||
    draft.endDate !== current.endDate ||
    habitIds.join(",") !== current.habitIds.join(",")
  );
}

function habitCountError(kind: PersonalChallengeKind, count: number) {
  if (kind === "group") {
    return count >= 2 && count <= PERSONAL_CHALLENGE_LIMITS.maxHabits
      ? null
      : "Choose 2 to 10 habits for a group challenge.";
  }
  if (kind === "completion") {
    return count >= 1 && count <= PERSONAL_CHALLENGE_LIMITS.maxHabits
      ? null
      : "Choose 1 to 10 habits.";
  }
  return count === 1 ? null : "This challenge uses one habit.";
}

function targetErrorFor(kind: PersonalChallengeKind, target: number, days: number) {
  if (typeof target !== "number" || !Number.isInteger(target) || target <= 0) {
    return "Target must be a whole number greater than zero.";
  }
  if (kind === "consistency") {
    return target <= 100 ? null : "Consistency is a percentage from 1 to 100.";
  }
  if (kind === "streak") {
    if (target > days) {
      return "That streak is longer than the challenge.";
    }
    return target <= PERSONAL_CHALLENGE_LIMITS.maxCountTarget ? null : "That target is too large.";
  }
  if (kind === "quantity") {
    return target <= PERSONAL_CHALLENGE_LIMITS.maxQuantityThousandths ? null : "That target is too large.";
  }
  if (kind === "counter") {
    return target <= PERSONAL_CHALLENGE_LIMITS.maxCounterTarget ? null : "That target is too large.";
  }
  if (kind === "duration") {
    return target <= PERSONAL_CHALLENGE_LIMITS.maxDurationSeconds ? null : "That target is too large.";
  }
  return target <= PERSONAL_CHALLENGE_LIMITS.maxCountTarget ? null : "That target is too large.";
}

function measurementUnit(
  draft: PersonalChallengeDraft,
  habits: Habit[],
): { ok: true; unit: string } | { ok: false; error: string } {
  if (!MEASURED_KINDS.has(draft.kind)) {
    return { ok: true, unit: draft.kind === "consistency" ? "%" : "" };
  }
  const habit = habits[0];
  if (!habit) {
    return { ok: false, error: "That habit is not on this save." };
  }
  const period = trackingForDate(habit, draft.startDate);
  if (!period) {
    return { ok: false, error: "This habit does not record that kind of measurement." };
  }
  if (draft.kind === "duration") {
    if (period.kind !== "duration") {
      return { ok: false, error: "Choose a duration habit for this challenge." };
    }
    return { ok: true, unit: "seconds" };
  }
  const expected = draft.kind === "quantity" ? "quantity" : "counter";
  if (period.kind !== expected) {
    return { ok: false, error: "Choose a habit that uses this measurement." };
  }
  const unit = (draft.unit ?? "").trim();
  if (!unit || unit !== period.unit) {
    return { ok: false, error: "The challenge unit must match the habit unit." };
  }
  if (unit.length > 40) {
    return { ok: false, error: "That unit name is too long." };
  }
  return { ok: true, unit };
}

function normalizeHabitIds(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > PERSONAL_CHALLENGE_LIMITS.maxHabits) {
    return null;
  }
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !entry.trim()) {
      return null;
    }
    ids.push(entry);
  }
  if (new Set(ids).size !== ids.length) {
    return null;
  }
  return ids;
}

function isChallengeId(value: string) {
  return /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

function coercePersonalChallenge(value: unknown): PersonalChallenge | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const entry = value as Partial<PersonalChallenge>;
  if (!entry.id || !isChallengeId(entry.id) || typeof entry.name !== "string") {
    return null;
  }
  if (!entry.kind || !PERSONAL_CHALLENGE_KINDS.includes(entry.kind)) {
    return null;
  }
  const habitIds = normalizeHabitIds(entry.habitIds);
  if (!habitIds || !isDateKey(entry.startDate) || !isDateKey(entry.endDate)) {
    return null;
  }
  if (typeof entry.target !== "number" || !Number.isInteger(entry.target) || entry.target <= 0) {
    return null;
  }
  if (typeof entry.revision !== "number" || !Number.isInteger(entry.revision) || entry.revision < 1) {
    return null;
  }
  return {
    id: entry.id,
    name: entry.name.slice(0, PERSONAL_CHALLENGE_LIMITS.nameMax),
    description: typeof entry.description === "string" ? entry.description.slice(0, PERSONAL_CHALLENGE_LIMITS.descriptionMax) : "",
    kind: entry.kind,
    habitIds,
    target: entry.target,
    unit: typeof entry.unit === "string" ? entry.unit.slice(0, 40) : "",
    startDate: entry.startDate,
    endDate: entry.endDate,
    createdAt: typeof entry.createdAt === "string" ? entry.createdAt : entry.startDate,
    updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : entry.startDate,
    cancelledAt: typeof entry.cancelledAt === "string" ? entry.cancelledAt : null,
    settledAt: typeof entry.settledAt === "string" ? entry.settledAt : null,
    settledProgress:
      typeof entry.settledProgress === "number" && Number.isInteger(entry.settledProgress)
        ? entry.settledProgress
        : null,
    settledOutcome: entry.settledOutcome === "completed" || entry.settledOutcome === "expired" ? entry.settledOutcome : null,
    habitLabels: Array.isArray(entry.habitLabels)
      ? entry.habitLabels.flatMap((label) =>
          label && typeof label.id === "string" && typeof label.title === "string"
            ? [{ id: label.id, title: label.title.slice(0, 160) }]
            : [],
        )
      : [],
    templateKey: typeof entry.templateKey === "string" ? entry.templateKey : null,
    revision: entry.revision,
  };
}

function joinUnit(amount: string, unit: string) {
  return unit ? `${amount} ${unit}` : amount;
}

function seedPersonalChallenges(rows: PersonalChallenge[], habits: Habit[]) {
  const known = new Set(habits.map((habit) => habit.id));
  const kept: PersonalChallenge[] = [];
  let open = 0;
  for (const row of rows) {
    if (row.habitIds.some((id) => !known.has(id))) {
      continue;
    }
    const isOpen = !row.cancelledAt && !row.settledAt;
    if (isOpen && open >= PERSONAL_CHALLENGE_LIMITS.maxOpen) {
      continue;
    }
    if (isOpen) {
      open += 1;
    }
    kept.push({ ...row, revision: 1 });
  }
  return kept;
}

function acceptNewSyncedChallenge(
  current: PersonalChallenge[],
  row: PersonalChallenge,
  habits: Habit[],
  today: string,
) {
  if (row.settledAt || row.cancelledAt) {
    return null;
  }
  const validated = validatePersonalChallengeDraft(challengeSave(habits, current), draftFrom(row), today, null);
  if (!validated.ok) {
    return null;
  }
  return {
    ...validated.challenge,
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    cancelledAt: null,
    settledAt: null,
    settledProgress: null,
    settledOutcome: null,
    revision: 1,
  };
}

function acceptScheduledEdit(
  current: PersonalChallenge[],
  existing: PersonalChallenge,
  row: PersonalChallenge,
  habits: Habit[],
  today: string,
) {
  const validated = validatePersonalChallengeDraft(
    challengeSave(habits, current),
    draftFrom(row),
    today,
    existing,
  );
  if (!validated.ok) {
    return null;
  }
  return {
    ...existing,
    ...validated.challenge,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: row.updatedAt,
    cancelledAt: null,
    settledAt: null,
    settledProgress: null,
    settledOutcome: null,
    revision: existing.revision + 1,
  };
}

function renameOnly(current: PersonalChallenge, row: PersonalChallenge) {
  const name = row.name.trim();
  const description = row.description.trim();
  if (
    name.length < PERSONAL_CHALLENGE_LIMITS.nameMin ||
    name.length > PERSONAL_CHALLENGE_LIMITS.nameMax ||
    description.length > PERSONAL_CHALLENGE_LIMITS.descriptionMax
  ) {
    return null;
  }
  if (name === current.name && description === current.description) {
    return null;
  }
  return {
    ...current,
    name,
    description,
    updatedAt: row.updatedAt,
    revision: current.revision + 1,
  };
}

function draftFrom(row: PersonalChallenge): PersonalChallengeDraft {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    kind: row.kind,
    habitIds: row.habitIds,
    target: row.target,
    unit: row.unit,
    startDate: row.startDate,
    endDate: row.endDate,
    templateKey: row.templateKey,
  };
}

function challengeSave(habits: Habit[], challenges: PersonalChallenge[]) {
  return { habits, personalChallenges: challenges } as HabitQuestData;
}

export function challengeEndDate(startDate: string, days: number) {
  if (!isDateKey(startDate) || !Number.isInteger(days) || days < 1) {
    return null;
  }
  return shiftDateKey(startDate, days - 1);
}
