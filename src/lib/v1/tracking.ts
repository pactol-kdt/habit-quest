import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getCurrentUser } from "~/lib/auth/session";
import { db } from "~/lib/db";
import { loadCatalogFromDb } from "~/lib/db/catalog-repository";
import { loadNormalizedSave, persistGamePatch } from "~/lib/db/habitquest-repository";
import { habitCompletions, habitDayProgress, saveMeta } from "~/lib/db/schema";
import { buildGamePatch, type GamePatch } from "~/lib/habitquest/game-patch";
import { resolvePersistentGameState } from "~/lib/habitquest/game-resolution";
import {
  applyDayProgress,
  applyFinishTarget,
  applyTimerCommand,
  applyUpgradeMinimumToFull,
  authorizeOccurrence,
  latestActivityDate,
  type HabitCompletion,
  type HabitDayProgress,
  type HabitTimerSession,
  type TimerCommand,
} from "@habitquest/shared";
import type { HabitQuestData } from "~/types/habitquest";

type Database = typeof db;

/** Measured progress, timers, and the attested finish-target shortcut. */


export type TrackingCommandResult =
  | {
      status: "ok";
      updatedAt: string;
      dayProgress: HabitDayProgress[];
      activeTimer: HabitTimerSession | null;
    }
  | { status: "unauthenticated" }
  | { status: "error"; error: string; needsConfirm?: "downgrade" | "remove" };

async function writeMeasuredState(
  database: Database,
  userId: string,
  before: HabitQuestData,
  after: HabitQuestData,
  today: string,
  zoneClaim: { saved: string | null; next: string | null },
) {
  const resolved = resolvePersistentGameState(after, { today });
  const patch = buildGamePatch(before, resolved.data);
  const updatedAt = new Date().toISOString();

  await database.transaction(async (tx) => {
    for (const next of resolved.data.completions) {
      const previous = before.completions.find((entry) => entry.id === next.id);
      if (!previous) {
        continue;
      }
      if (
        previous.minimum === next.minimum &&
        previous.expEarned === next.expEarned &&
        Boolean(previous.crit) === Boolean(next.crit)
      ) {
        continue;
      }
      const updated = await tx
        .update(habitCompletions)
        .set({
          expEarned: next.expEarned,
          streakBonusExp: next.streakBonusExp,
          crit: Boolean(next.crit),
          minimum: next.minimum === true,
        })
        .where(
          and(
            eq(habitCompletions.userId, userId),
            eq(habitCompletions.id, next.id),
            eq(habitCompletions.expEarned, previous.expEarned),
            eq(habitCompletions.minimum, previous.minimum === true),
            eq(habitCompletions.crit, Boolean(previous.crit)),
          ),
        )
        .returning({ id: habitCompletions.id });
      if (!updated.length) {
        throw new Error("This progress changed somewhere else. Refresh and try again.");
      }
    }

    await persistGamePatch(tx as unknown as Database, userId, patch);

    for (const progress of resolved.data.dayProgress ?? []) {
      const earlier = (before.dayProgress ?? []).find(
        (entry) => entry.habitId === progress.habitId && entry.date === progress.date,
      );
      if (
        earlier &&
        earlier.amount === progress.amount &&
        earlier.revision === progress.revision
      ) {
        continue;
      }
      if (!earlier) {
        try {
          await tx.insert(habitDayProgress).values({
            id: progress.id,
            userId,
            habitId: progress.habitId,
            date: progress.date,
            amount: progress.amount,
            trackingPeriodId: progress.trackingPeriodId,
            revision: progress.revision,
            operationIds: progress.operationIds,
            updatedAt: progress.updatedAt,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (/duplicate|uniq_progress/i.test(message)) {
            throw new Error("This progress changed somewhere else. Refresh and try again.");
          }
          throw error;
        }
        continue;
      }
      const updated = await tx
        .update(habitDayProgress)
        .set({
          amount: progress.amount,
          trackingPeriodId: progress.trackingPeriodId,
          revision: progress.revision,
          operationIds: progress.operationIds,
          updatedAt: progress.updatedAt,
        })
        .where(
          and(
            eq(habitDayProgress.userId, userId),
            eq(habitDayProgress.habitId, progress.habitId),
            eq(habitDayProgress.date, progress.date),
            eq(habitDayProgress.revision, earlier.revision),
          ),
        )
        .returning({ id: habitDayProgress.id });
      if (!updated.length) {
        throw new Error("This progress changed somewhere else. Refresh and try again.");
      }
    }

    const timerWrite = await tx
      .update(saveMeta)
      .set({
        activeTimer: resolved.data.activeTimer ?? null,
        updatedAt,
        occurrenceTimeZone: zoneClaim.next ?? zoneClaim.saved,
      })
      .where(
        and(
          eq(saveMeta.userId, userId),
          sql`(${saveMeta.activeTimer}->>'id') is not distinct from ${before.activeTimer?.id ?? null}`,
          sql`${saveMeta.occurrenceTimeZone} is not distinct from ${zoneClaim.saved}`,
        ),
      )
      .returning({ userId: saveMeta.userId });
    if (!timerWrite.length) {
      throw new Error("This progress changed somewhere else. Refresh and try again.");
    }
  });

  return { updatedAt, data: resolved.data };
}

async function withSave(
  today: string,
  timeZone: string | null,
  mutate: (data: HabitQuestData) =>
    | { ok: true; data: HabitQuestData }
    | { ok: false; error: string; needsConfirm?: "downgrade" | "remove" },
  finalizeTimer = false,
): Promise<TrackingCommandResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { status: "unauthenticated" };
  }
  const catalog = await loadCatalogFromDb(db);
  const existing = await loadNormalizedSave(db, user.id, catalog);
  if (!existing) {
    return { status: "error", error: "No cloud save." };
  }
  const decision = authorizeOccurrence({
    savedZone: existing.occurrenceTimeZone,
    requestedZone: timeZone,
    dateKey: today,
    latestDate: latestActivityDate(existing.data),
    timerDate: finalizeTimer ? existing.data.activeTimer?.date ?? null : null,
  });
  if (!decision.ok) {
    return { status: "error", error: decision.error };
  }
  const mutation = mutate(existing.data);
  if (!mutation.ok) {
    return { status: "error", error: mutation.error, needsConfirm: mutation.needsConfirm };
  }
  try {
    const written = await writeMeasuredState(db, user.id, existing.data, mutation.data, decision.today, {
      saved: existing.occurrenceTimeZone,
      next: decision.persistZone,
    });
    const changed = (written.data.dayProgress ?? []).filter((progress) => {
      const earlier = (existing.data.dayProgress ?? []).find(
        (entry) => entry.habitId === progress.habitId && entry.date === progress.date,
      );
      return !earlier || earlier.amount !== progress.amount || earlier.revision !== progress.revision;
    });
    return {
      status: "ok",
      updatedAt: written.updatedAt,
      dayProgress: changed,
      activeTimer: written.data.activeTimer ?? null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save progress.";
    return { status: "error", error: message };
  }
}

export function recordMeasuredProgress(
  habitId: string,
  today: string,
  input: {
    op: "increment" | "decrement" | "set" | "reset";
    amount?: number;
    operationId: string;
    expectedRevision?: number;
    confirm?: "downgrade" | "remove" | null;
  },
  timeZone: string | null = null,
) {
  return withSave(today, timeZone, (data) => applyDayProgress(data, habitId, today, input));
}

export function upgradeMeasuredFinish(habitId: string, today: string, timeZone: string | null = null) {
  return withSave(today, timeZone, (data) => applyUpgradeMinimumToFull(data, habitId, today));
}

export function commandDurationTimer(command: TimerCommand, today: string, timeZone: string | null = null) {
  return withSave(today, timeZone, (data) => applyTimerCommand(data, today, command), command.type !== "start");
}

export type FinishTargetResult =
  | ({
      status: "ok";
      habitId: string;
      date: string;
      completion: HabitCompletion;
      rewardSystems: HabitQuestData["rewardSystems"];
      dayProgress: HabitDayProgress[];
      activeTimer: HabitTimerSession | null;
    } & Omit<GamePatch, "completions" | "rewardSystems">)
  | { status: "unauthenticated" }
  | { status: "error"; error: string };

export async function finishMeasuredTarget(
  habitId: string,
  today: string,
  input: { operationId: string; expectedRevision?: number },
  timeZone: string | null = null,
): Promise<FinishTargetResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { status: "unauthenticated" };
  }
  const catalog = await loadCatalogFromDb(db);
  const existing = await loadNormalizedSave(db, user.id, catalog);
  if (!existing) {
    return { status: "error", error: "No cloud save." };
  }
  const decision = authorizeOccurrence({
    savedZone: existing.occurrenceTimeZone,
    requestedZone: timeZone,
    dateKey: today,
    latestDate: latestActivityDate(existing.data),
  });
  if (!decision.ok) {
    return { status: "error", error: decision.error };
  }
  const mutation = applyFinishTarget(existing.data, habitId, decision.today, input);
  if (!mutation.ok) {
    return { status: "error", error: mutation.error };
  }
  try {
    const written = await writeMeasuredState(db, user.id, existing.data, mutation.data, decision.today, {
      saved: existing.occurrenceTimeZone,
      next: decision.persistZone,
    });
    const completion = written.data.completions.find(
      (entry) => entry.habitId === habitId && entry.date === decision.today,
    );
    if (!completion) {
      return { status: "error", error: "Missing completion." };
    }
    const patch = buildGamePatch(existing.data, written.data);
    const { completions: _completions, rewardSystems: _rewardSystems, ...rest } = patch;
    const changed = (written.data.dayProgress ?? []).filter((progress) => {
      const earlier = (existing.data.dayProgress ?? []).find(
        (entry) => entry.habitId === progress.habitId && entry.date === progress.date,
      );
      return !earlier || earlier.amount !== progress.amount || earlier.revision !== progress.revision;
    });
    return {
      status: "ok",
      habitId,
      date: decision.today,
      completion,
      rewardSystems: written.data.rewardSystems,
      dayProgress: changed,
      activeTimer: written.data.activeTimer ?? null,
      updatedAt: written.updatedAt,
      ...rest,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save progress.";
    return { status: "error", error: message };
  }
}
