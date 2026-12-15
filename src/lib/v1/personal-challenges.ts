import "server-only";

import { and, eq, sql } from "drizzle-orm";
import {
  applyCancelPersonalChallenge,
  applyCreatePersonalChallenge,
  applyEditPersonalChallenge,
  authorizeOccurrence,
  dateKeyInTimeZone,
  getTodayDateKey,
  latestActivityDate,
  readTimeZone,
  scorePersonalChallenge,
  settlePersonalChallenges,
  type PersonalChallenge,
  type PersonalChallengeDraft,
} from "@habitquest/shared";
import { getCurrentUser } from "~/lib/auth/session";
import { ensureDatabase } from "~/lib/db";
import {
  loadNormalizedSave,
  personalChallengeFromRow,
  personalChallengeToRow,
} from "~/lib/db/habitquest-repository";
import { personalChallenges, saveMeta } from "~/lib/db/schema";
import type { HabitQuestData } from "~/types/habitquest";

export type PersonalChallengeCommandResult =
  | {
      status: "ok";
      challenges: PersonalChallenge[];
      scores: PersonalChallengeScoreSummary[];
      challenge?: PersonalChallenge;
      updatedAt: string;
    }
  | { status: "unauthenticated" }
  | { status: "error"; error: string };

export interface PersonalChallengeScoreSummary {
  challengeId: string;
  progress: number;
  target: number;
  status: string;
  eligible: number | null;
  met: boolean;
  notice: string | null;
}

export function personalChallengeStatus(error: string) {
  if (/somewhere else|settled|locked|five personal/i.test(error)) {
    return 409;
  }
  if (/not found|no cloud save/i.test(error)) {
    return 404;
  }
  return 400;
}

function summarize(data: HabitQuestData, today: string): PersonalChallengeScoreSummary[] {
  return (data.personalChallenges ?? []).map((challenge) => {
    const score = scorePersonalChallenge(data, challenge, today);
    return {
      challengeId: challenge.id,
      progress: score.progress,
      target: score.target,
      status: score.status,
      eligible: score.eligible,
      met: score.met,
      notice: score.notice,
    };
  });
}

function occurrenceDecision(
  savedZone: string | null,
  requestedZone: string | null,
  latestDate: string | null,
  now: Date,
) {
  const saved = savedZone ? readTimeZone(savedZone) : null;
  const requested = requestedZone ? readTimeZone(requestedZone) : null;
  const guess =
    (saved && dateKeyInTimeZone(now, saved)) ||
    (requested && dateKeyInTimeZone(now, requested)) ||
    getTodayDateKey(now);
  return authorizeOccurrence({
    savedZone,
    requestedZone,
    dateKey: guess,
    latestDate,
    now,
  });
}

async function withChallengeLock(
  userId: string,
  savedZone: string | null,
  persistZone: string | null,
  today: string,
  mutate: (data: HabitQuestData, today: string, nowIso: string) =>
    | { ok: true; data: HabitQuestData; challenge?: PersonalChallenge }
    | { ok: false; error: string },
): Promise<PersonalChallengeCommandResult> {
  const database = await ensureDatabase();
  const existing = await loadNormalizedSave(database, userId);
  if (!existing) {
    return { status: "error", error: "No cloud save." };
  }
  const nowIso = new Date().toISOString();
  try {
    const written = await database.transaction(async (tx) => {
      const locked = await tx
        .update(saveMeta)
        .set({ occurrenceTimeZone: persistZone ?? savedZone })
        .where(
          and(
            eq(saveMeta.userId, userId),
            sql`${saveMeta.occurrenceTimeZone} is not distinct from ${savedZone}`,
          ),
        )
        .returning({ userId: saveMeta.userId });
      if (!locked.length) {
        throw new Error("This progress changed somewhere else. Refresh and try again.");
      }
      const rows = await tx
        .select()
        .from(personalChallenges)
        .where(eq(personalChallenges.userId, userId));
      const fresh: HabitQuestData = {
        ...existing.data,
        personalChallenges: rows.map((row) => personalChallengeFromRow(row)),
      };
      const mutation = mutate(fresh, today, nowIso);
      if (!mutation.ok) {
        throw new Error(mutation.error);
      }
      const before = JSON.stringify(fresh.personalChallenges ?? []);
      const next = mutation.data.personalChallenges ?? [];
      if (JSON.stringify(next) !== before) {
        await tx.delete(personalChallenges).where(eq(personalChallenges.userId, userId));
        if (next.length) {
          await tx.insert(personalChallenges).values(next.map((challenge) => personalChallengeToRow(userId, challenge)));
        }
      }
      return mutation.data;
    });
    return {
      status: "ok",
      challenges: written.personalChallenges ?? [],
      scores: summarize(written, today),
      updatedAt: nowIso,
    };
  } catch (error) {
    return {
      status: "error",
      error: error instanceof Error ? error.message : "Could not save the challenge.",
    };
  }
}

const ZONE_LOCK_ERROR = "This progress changed somewhere else. Refresh and try again.";

async function runChallengeCommand(
  timeZone: string | null,
  mutate: (data: HabitQuestData, today: string, nowIso: string) =>
    | { ok: true; data: HabitQuestData; challenge?: PersonalChallenge }
    | { ok: false; error: string },
): Promise<PersonalChallengeCommandResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { status: "unauthenticated" };
  }
  let last: PersonalChallengeCommandResult = { status: "error", error: ZONE_LOCK_ERROR };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const database = await ensureDatabase();
    const existing = await loadNormalizedSave(database, user.id);
    if (!existing) {
      return { status: "error", error: "No cloud save." };
    }
    const decision = occurrenceDecision(
      existing.occurrenceTimeZone,
      timeZone,
      latestActivityDate(existing.data),
      new Date(),
    );
    if (!decision.ok) {
      return { status: "error", error: decision.error };
    }
    last = await withChallengeLock(
      user.id,
      existing.occurrenceTimeZone,
      decision.persistZone,
      decision.today,
      mutate,
    );
    if (last.status !== "error" || last.error !== ZONE_LOCK_ERROR) {
      return last;
    }
  }
  return last;
}

export async function listPersonalChallengesCommand(
  timeZone: string | null,
): Promise<PersonalChallengeCommandResult> {
  return runChallengeCommand(timeZone, (data, today, nowIso) => {
    const settled = settlePersonalChallenges(data, today, nowIso);
    return { ok: true, data: settled.data };
  });
}

export async function createPersonalChallengeCommand(
  draft: PersonalChallengeDraft,
  timeZone: string | null,
): Promise<PersonalChallengeCommandResult> {
  return runChallengeCommand(timeZone, (data, today, nowIso) =>
    applyCreatePersonalChallenge(data, draft, nowIso, today),
  );
}

export async function editPersonalChallengeCommand(
  challengeId: string,
  draft: PersonalChallengeDraft,
  timeZone: string | null,
): Promise<PersonalChallengeCommandResult> {
  return runChallengeCommand(timeZone, (data, today, nowIso) =>
    applyEditPersonalChallenge(data, challengeId, draft, nowIso, today),
  );
}

export async function cancelPersonalChallengeCommand(
  challengeId: string,
  timeZone: string | null,
  expectedRevision?: number,
): Promise<PersonalChallengeCommandResult> {
  return runChallengeCommand(timeZone, (data, today, nowIso) =>
    applyCancelPersonalChallenge(data, challengeId, nowIso, today, expectedRevision),
  );
}
