import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCreateHabit, applyPauseHabit } from "./habit-crud-mutations.ts";
import { shiftDateKey } from "./habit-lifecycle.ts";
import { applyCompleteHabitForToday, applyFinishTarget, applyUncompleteHabitForToday } from "./habit-mutations.ts";
import { settleHabitDayProgress } from "./day-settlement.ts";
import {
  applyDayProgress,
  applyTimerCommand,
  applyUpgradeMinimumToFull,
  completionAllowed,
  authorizeOccurrence,
  dateIsTodaySomewhere,
  dateKeyInTimeZone,
  latestActivityDate,
  localDayEndMs,
  occurrenceDateAllowed,
  openOccurrenceConflict,
  OPERATION_ID_LIMIT,
  timerElapsedSeconds,
  zonedDayEndMs,
  trackingChangeStartsOn,
  trackingForDate,
  validateTrackingInput,
} from "./habit-tracking.ts";
import { finishCountsByHabit, masteryExpFromFinishCounts } from "./habit-mastery.ts";
import { applyClaimSeasonPassLevel } from "./reward-claim-mutations.ts";
import { createSeedData } from "./seed.ts";
import { emptyHabitFormValues, getDifficultyExp, getMinimumCompletionExp, getTodayDateKey } from "./utils.ts";
import type { HabitFormValues, HabitQuestData } from "./types.ts";

function form(patch: Partial<HabitFormValues>): HabitFormValues {
  return { ...emptyHabitFormValues(), title: "Read", ...patch };
}

function createMeasured(data: HabitQuestData, patch: Partial<HabitFormValues>) {
  const created = applyCreateHabit(data, form(patch));
  assert.equal(created.ok, true);
  if (!created.ok || !created.habit) {
    throw new Error("expected habit");
  }
  return created;
}

describe("advanced habit tracking", () => {
  it("keeps a simple habit on the existing check", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), { title: "Stretch" });
    assert.equal(trackingForDate(created.habit!, today), null);
    const finished = applyCompleteHabitForToday(created.data, created.habitId, today, {});
    assert.equal(finished.ok, true);
  });

  it("rejects an invalid quantity target", () => {
    assert.equal(validateTrackingInput({
      kind: "quantity",
      fullTarget: "0",
      minimumTarget: "",
      unit: "pages",
      step: "1",
    }).ok, false);
    assert.equal(validateTrackingInput({
      kind: "quantity",
      fullTarget: "20",
      minimumTarget: "20",
      unit: "pages",
      step: "1",
    }).ok, false);
    assert.equal(validateTrackingInput({
      kind: "counter",
      fullTarget: "1.5",
      minimumTarget: "",
      unit: "reps",
      step: "1",
    }).ok, false);
    assert.equal(validateTrackingInput({
      kind: "quantity",
      fullTarget: "NaN",
      minimumTarget: "",
      unit: "pages",
      step: "1",
    }).ok, false);
  });

  it("stores quantity progress as thousandths and allows more than the target", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "quantity",
      trackingFull: "20",
      trackingMinimum: "5",
      trackingUnit: "pages",
      trackingStep: "1",
    });
    const logged = applyDayProgress(created.data, created.habitId, today, {
      op: "set",
      amount: 35_000,
      operationId: "set-1",
    });
    assert.equal(logged.ok, true);
    if (!logged.ok) {
      return;
    }
    assert.equal(logged.progress.amount, 35_000);
    const replay = applyDayProgress(logged.data, created.habitId, today, {
      op: "increment",
      amount: 1000,
      operationId: "set-1",
    });
    assert.equal(replay.ok, true);
    if (!replay.ok) {
      return;
    }
    assert.equal(replay.progress.amount, 35_000);
  });

  it("requires the numeric target before a measured finish", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "counter",
      trackingFull: "10",
      trackingMinimum: "4",
      trackingUnit: "reps",
      trackingStep: "1",
    });
    const tooSoon = applyCompleteHabitForToday(created.data, created.habitId, today, { minimum: true });
    assert.equal(tooSoon.ok, false);
    const partial = applyDayProgress(created.data, created.habitId, today, {
      op: "set",
      amount: 4,
      operationId: "reps",
    });
    assert.equal(partial.ok, true);
    if (!partial.ok) {
      return;
    }
    const minimum = applyCompleteHabitForToday(partial.data, created.habitId, today, { minimum: true });
    assert.equal(minimum.ok, true);
    if (!minimum.ok) {
      return;
    }
    const fullTooSoon = applyCompleteHabitForToday(minimum.data, created.habitId, today, {});
    assert.equal(fullTooSoon.ok, false);
  });

  it("upgrades one minimum finish into one full finish", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      difficulty: "medium",
      trackingKind: "counter",
      trackingFull: "10",
      trackingMinimum: "4",
      trackingUnit: "reps",
      trackingStep: "1",
    });
    const partial = applyDayProgress(created.data, created.habitId, today, {
      op: "set",
      amount: 10,
      operationId: "full",
    });
    assert.equal(partial.ok, true);
    if (!partial.ok) {
      return;
    }
    const minimum = applyCompleteHabitForToday(partial.data, created.habitId, today, { minimum: true });
    assert.equal(minimum.ok, true);
    if (!minimum.ok || !minimum.completion) {
      return;
    }
    const upgraded = applyUpgradeMinimumToFull(minimum.data, created.habitId, today);
    assert.equal(upgraded.ok, true);
    if (!upgraded.ok) {
      return;
    }
    assert.equal(upgraded.data.completions.filter((entry) => entry.habitId === created.habitId).length, 1);
    assert.equal(upgraded.completion.id, minimum.completion.id);
    assert.notEqual(upgraded.completion.minimum, true);
    assert.equal(upgraded.completion.expEarned >= getDifficultyExp("medium"), true);
    const counts = finishCountsByHabit(upgraded.data.completions, today).get(created.habitId);
    assert.equal(counts?.full, 1);
    assert.equal(counts?.minimum, 0);
    assert.equal(masteryExpFromFinishCounts(counts?.full ?? 0, counts?.minimum ?? 0), 10);

    const direct = applyCompleteHabitForToday(partial.data, created.habitId, today, {});
    assert.equal(direct.ok, true);
    if (!direct.ok || !direct.completion) {
      return;
    }
    const upgradedSettled = settleHabitDayProgress(upgraded.data, today).data;
    const directSettled = settleHabitDayProgress(direct.data, today).data;
    assert.equal(upgradedSettled.userProgress.totalExp, directSettled.userProgress.totalExp);
    assert.equal(upgradedSettled.userProgress.level, directSettled.userProgress.level);
    assert.equal(upgradedSettled.wallet.totalCoins, directSettled.wallet.totalCoins);
    assert.equal(upgradedSettled.userProgress.totalCompletedHabits, directSettled.userProgress.totalCompletedHabits);
    assert.equal(upgraded.completion.expEarned, direct.completion.expEarned);
    assert.equal(Boolean(upgraded.completion.crit), Boolean(direct.completion.crit));
  });

  it("asks before a correction removes a recorded finish and undo keeps the amount", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "counter",
      trackingFull: "10",
      trackingMinimum: "4",
      trackingUnit: "reps",
      trackingStep: "1",
    });
    const logged = applyDayProgress(created.data, created.habitId, today, {
      op: "set",
      amount: 10,
      operationId: "logged",
    });
    assert.equal(logged.ok, true);
    if (!logged.ok) {
      return;
    }
    const finished = applyCompleteHabitForToday(logged.data, created.habitId, today, {});
    assert.equal(finished.ok, true);
    if (!finished.ok) {
      return;
    }
    const blocked = applyDayProgress(finished.data, created.habitId, today, {
      op: "set",
      amount: 2,
      operationId: "lower",
    });
    assert.equal(blocked.ok, false);
    if (blocked.ok) {
      return;
    }
    assert.equal(blocked.needsConfirm, "remove");
    const undone = applyUncompleteHabitForToday(finished.data, created.habitId, today);
    assert.equal(undone.ok, true);
    if (!undone.ok) {
      return;
    }
    assert.equal(undone.data.dayProgress?.find((entry) => entry.habitId === created.habitId)?.amount, 10);
    assert.equal(completionAllowed(undone.data, created.habit!, today, false).ok, true);
  });

  it("saves a timer once and caps it at local midnight", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "duration",
      trackingFull: "60",
      trackingUnit: "minutes",
      trackingStep: "1",
    });
    const started = applyTimerCommand(created.data, today, {
      type: "start",
      habitId: created.habitId,
      now: new Date().toISOString(),
    });
    assert.equal(started.ok, true);
    if (!started.ok || !started.data.activeTimer) {
      return;
    }
    const end = localDayEndMs(today);
    const elapsed = timerElapsedSeconds(
      { ...started.data.activeTimer, runningSince: new Date(end - 30_000).toISOString(), accumulatedSeconds: 0 },
      new Date(end + 90_000).toISOString(),
    );
    assert.equal(elapsed.capped, true);
    assert.equal(elapsed.seconds, 30);
    const stopped = applyTimerCommand(started.data, today, {
      type: "stop",
      now: new Date(Date.now() + 5000).toISOString(),
      operationId: "stop-1",
    });
    assert.equal(stopped.ok, true);
    if (!stopped.ok) {
      return;
    }
    assert.equal(stopped.data.activeTimer, null);
    const again = applyTimerCommand(stopped.data, today, {
      type: "stop",
      now: new Date().toISOString(),
      operationId: "stop-1",
    });
    assert.equal(again.ok, false);
  });

  it("starts a target change tomorrow after progress and blocks pause while a timer is open", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "counter",
      trackingFull: "8",
      trackingUnit: "glasses",
      trackingStep: "1",
    });
    const logged = applyDayProgress(created.data, created.habitId, today, {
      op: "increment",
      operationId: "glass",
    });
    assert.equal(logged.ok, true);
    if (!logged.ok) {
      return;
    }
    assert.notEqual(trackingChangeStartsOn(created.habit!, today, logged.data), today);
    const timed = createMeasured(createSeedData(), {
      trackingKind: "duration",
      trackingFull: "15",
      trackingUnit: "minutes",
      trackingStep: "1",
    });
    const running = applyTimerCommand(timed.data, today, {
      type: "start",
      habitId: timed.habitId,
      now: new Date().toISOString(),
    });
    assert.equal(running.ok, true);
    if (!running.ok) {
      return;
    }
    const paused = applyPauseHabit(running.data, timed.habitId, null, today);
    assert.equal(paused.ok, false);
    assert.equal(getMinimumCompletionExp("easy") > 0, true);
  });

  it("keeps a claimed season reward when a minimum finish is upgraded, undone, and redone", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      difficulty: "medium",
      trackingKind: "counter",
      trackingFull: "10",
      trackingMinimum: "4",
      trackingUnit: "reps",
      trackingStep: "1",
    });
    const logged = applyDayProgress(created.data, created.habitId, today, {
      op: "set",
      amount: 10,
      operationId: "claim-log",
    });
    assert.equal(logged.ok, true);
    if (!logged.ok) {
      return;
    }
    const minimum = applyCompleteHabitForToday(logged.data, created.habitId, today, { minimum: true });
    assert.equal(minimum.ok, true);
    if (!minimum.ok) {
      return;
    }
    const settledMinimum = settleHabitDayProgress(minimum.data, today).data;
    const claimable = {
      ...settledMinimum,
      seasonPass: { ...settledMinimum.seasonPass, level: 2 },
      levelUnlocks: settledMinimum.levelUnlocks.map((unlock) =>
        unlock.feature === "season-pass" ? { ...unlock, unlocked: true } : unlock,
      ),
    };
    const claim = applyClaimSeasonPassLevel(claimable, 2);
    assert.equal(claim.ok, true);
    if (!claim.ok) {
      return;
    }
    const claimCoins = claim.data.wallet.totalCoins - claimable.wallet.totalCoins;
    assert.equal(claimCoins, 2);
    const upgraded = applyUpgradeMinimumToFull(claim.data, created.habitId, today);
    assert.equal(upgraded.ok, true);
    if (!upgraded.ok) {
      return;
    }
    const settledUpgrade = settleHabitDayProgress(upgraded.data, today).data;
    assert.equal(settledUpgrade.completions.filter((entry) => entry.habitId === created.habitId).length, 1);
    assert.deepEqual(settledUpgrade.seasonPass.claimedLevels, [2]);
    assert.equal(applyClaimSeasonPassLevel(settledUpgrade, 2).ok, false);
    const counts = finishCountsByHabit(settledUpgrade.completions, today).get(created.habitId);
    assert.equal(masteryExpFromFinishCounts(counts?.full ?? 0, counts?.minimum ?? 0), 10);

    const undone = applyUncompleteHabitForToday(settledUpgrade, created.habitId, today);
    assert.equal(undone.ok, true);
    if (!undone.ok) {
      return;
    }
    const settledUndo = settleHabitDayProgress(undone.data, today).data;
    assert.equal(settledUndo.completions.some((entry) => entry.habitId === created.habitId), false);
    assert.equal(settledUndo.dayProgress?.find((entry) => entry.habitId === created.habitId)?.amount, 10);
    assert.deepEqual(settledUndo.seasonPass.claimedLevels, [2]);
    assert.ok(settledUndo.userProgress.expHistory.some((entry) => entry.source === "season"));

    const redone = applyCompleteHabitForToday(settledUndo, created.habitId, today, {});
    assert.equal(redone.ok, true);
    if (!redone.ok || !redone.completion) {
      return;
    }
    const settledRedo = settleHabitDayProgress(redone.data, today).data;
    assert.equal(settledRedo.completions.filter((entry) => entry.habitId === created.habitId).length, 1);
    assert.equal(redone.completion.expEarned, upgraded.completion.expEarned);
    assert.equal(Boolean(redone.completion.crit), Boolean(upgraded.completion.crit));
    assert.deepEqual(settledRedo.seasonPass.claimedLevels, [2]);
  });

  it("rejects a forgotten operation id after the retention limit", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "counter",
      trackingFull: "100",
      trackingUnit: "reps",
      trackingStep: "1",
    });
    let data = created.data;
    for (let index = 1; index <= OPERATION_ID_LIMIT + 1; index += 1) {
      const next = applyDayProgress(data, created.habitId, today, {
        op: "increment",
        operationId: `${index}:op`,
      });
      assert.equal(next.ok, true);
      if (!next.ok) {
        return;
      }
      data = next.data;
    }
    const row = data.dayProgress?.find((entry) => entry.habitId === created.habitId);
    assert.equal(row?.amount, OPERATION_ID_LIMIT + 1);
    assert.equal(row?.operationIds.length, OPERATION_ID_LIMIT);
    assert.equal(row?.operationIds.includes("1:op"), false);
    assert.equal(row?.operationIds.includes(`${OPERATION_ID_LIMIT + 1}:op`), true);
    const retained = applyDayProgress(data, created.habitId, today, {
      op: "increment",
      operationId: `${OPERATION_ID_LIMIT + 1}:op`,
    });
    assert.equal(retained.ok, true);
    if (!retained.ok) {
      return;
    }
    assert.equal(retained.progress.amount, OPERATION_ID_LIMIT + 1);
    const forgotten = applyDayProgress(data, created.habitId, today, {
      op: "increment",
      operationId: "1:op",
    });
    assert.equal(forgotten.ok, false);
    const unsequenced = applyDayProgress(data, created.habitId, today, {
      op: "increment",
      operationId: "op-late",
    });
    assert.equal(unsequenced.ok, false);
    const fresh = applyDayProgress(data, created.habitId, today, {
      op: "increment",
      operationId: `${OPERATION_ID_LIMIT + 2}:op`,
    });
    assert.equal(fresh.ok, true);
    if (!fresh.ok) {
      return;
    }
    assert.equal(fresh.progress.amount, OPERATION_ID_LIMIT + 2);
  });

  it("caps a timer at local midnight across month, week, and year boundaries", () => {
    for (const date of ["2026-01-31", "2026-02-28", "2024-02-29", "2026-12-06", "2026-12-31"]) {
      const end = localDayEndMs(date);
      const boundary = new Date(end);
      const [year, month, day] = date.split("-").map(Number);
      const expected = new Date(year!, (month ?? 1) - 1, (day ?? 1) + 1);
      assert.equal(boundary.getHours(), 0);
      assert.equal(boundary.getMinutes(), 0);
      assert.equal(boundary.getFullYear(), expected.getFullYear());
      assert.equal(boundary.getMonth(), expected.getMonth());
      assert.equal(boundary.getDate(), expected.getDate());
      const elapsed = timerElapsedSeconds(
        {
          id: "timer",
          habitId: "habit",
          date,
          status: "running",
          runningSince: new Date(end - 45_000).toISOString(),
          accumulatedSeconds: 0,
          revision: 1,
        },
        new Date(end + 120_000).toISOString(),
      );
      assert.equal(elapsed.capped, true);
      assert.equal(elapsed.seconds, 45);
    }
  });

  it("uses timestamp deltas across a daylight-saving clock change and rejects a bad clock", () => {
    const springStart = new Date(2026, 2, 8, 0, 30, 0, 0);
    const springLater = new Date(2026, 2, 8, 3, 30, 0, 0);
    const elapsed = timerElapsedSeconds(
      {
        id: "timer",
        habitId: "habit",
        date: "2026-03-08",
        status: "running",
        runningSince: springStart.toISOString(),
        accumulatedSeconds: 0,
        revision: 1,
      },
      springLater.toISOString(),
    );
    const cap = localDayEndMs("2026-03-08");
    const expected = Math.floor((Math.min(springLater.getTime(), cap) - springStart.getTime()) / 1000);
    assert.equal(elapsed.invalid, false);
    assert.equal(elapsed.seconds, expected);
    assert.equal(springStart.getTimezoneOffset() === springLater.getTimezoneOffset() || expected < 3 * 60 * 60, true);
    const backwards = timerElapsedSeconds(
      {
        id: "timer",
        habitId: "habit",
        date: "2026-06-01",
        status: "running",
        runningSince: "2026-06-01T12:00:00.000Z",
        accumulatedSeconds: 15,
        revision: 1,
      },
      "2026-06-01T11:00:00.000Z",
    );
    assert.equal(backwards.seconds, 15);
    const invalid = timerElapsedSeconds(
      {
        id: "timer",
        habitId: "habit",
        date: "2026-06-01",
        status: "running",
        runningSince: "not-a-time",
        accumulatedSeconds: 0,
        revision: 1,
      },
      new Date().toISOString(),
    );
    assert.equal(invalid.invalid, true);
  });

  it("recovers a previous day's timer without creating a finish", () => {
    const today = getTodayDateKey();
    const yesterday = shiftDateKey(today, -1);
    const created = createMeasured(createSeedData(), {
      trackingKind: "duration",
      trackingFull: "60",
      trackingUnit: "minutes",
      trackingStep: "1",
    });
    const cap = localDayEndMs(yesterday);
    const running = {
      ...created.data,
      activeTimer: {
        id: "timer-old",
        habitId: created.habitId,
        date: yesterday,
        status: "running" as const,
        runningSince: new Date(cap - 20_000).toISOString(),
        accumulatedSeconds: 0,
        revision: 1,
      },
    };
    const stopped = applyTimerCommand(running, today, {
      type: "stop",
      now: new Date(cap + 60_000).toISOString(),
      operationId: "recover-1",
    });
    assert.equal(stopped.ok, true);
    if (!stopped.ok) {
      return;
    }
    assert.equal(stopped.data.activeTimer, null);
    assert.equal(
      stopped.data.dayProgress?.find((entry) => entry.habitId === created.habitId && entry.date === yesterday)?.amount,
      20,
    );
    assert.equal(stopped.data.completions.some((entry) => entry.habitId === created.habitId), false);
    const again = applyTimerCommand(stopped.data, today, {
      type: "stop",
      now: new Date().toISOString(),
      operationId: "recover-1",
    });
    assert.equal(again.ok, false);
  });

  it("caps a timer at the timezone where it started, including daylight-saving jumps", () => {
    const springEnd = zonedDayEndMs("2026-03-08", "America/New_York");
    const beforeSpring = zonedDayEndMs("2026-03-07", "America/New_York");
    const fallEnd = zonedDayEndMs("2026-11-01", "America/New_York");
    const beforeFall = zonedDayEndMs("2026-10-31", "America/New_York");
    assert.equal(springEnd, Date.parse("2026-03-09T04:00:00.000Z"));
    assert.equal(beforeSpring, Date.parse("2026-03-08T05:00:00.000Z"));
    assert.equal(fallEnd, Date.parse("2026-11-02T05:00:00.000Z"));
    assert.equal(beforeFall, Date.parse("2026-11-01T04:00:00.000Z"));
    assert.equal(zonedDayEndMs("2026-06-15", "Not/AZone"), null);

    const spring = timerElapsedSeconds(
      {
        id: "timer",
        habitId: "habit",
        date: "2026-03-08",
        status: "running",
        runningSince: "2026-03-08T06:30:00.000Z",
        accumulatedSeconds: 0,
        revision: 1,
        timeZone: "America/New_York",
      },
      "2026-03-08T07:30:00.000Z",
    );
    assert.equal(spring.seconds, 3600);
    assert.equal(spring.capped, false);

    const manilaEnd = zonedDayEndMs("2026-06-15", "Asia/Manila");
    const newYorkEnd = zonedDayEndMs("2026-06-15", "America/New_York");
    assert.notEqual(manilaEnd, newYorkEnd);
    assert.equal(manilaEnd, Date.parse("2026-06-15T16:00:00.000Z"));
    assert.equal(newYorkEnd, Date.parse("2026-06-16T04:00:00.000Z"));
    const started = "2026-06-15T17:00:00.000Z";
    const later = "2026-06-15T18:00:00.000Z";
    const base = {
      id: "timer",
      habitId: "habit",
      date: "2026-06-15",
      status: "running" as const,
      runningSince: started,
      accumulatedSeconds: 0,
      revision: 1,
    };
    const newYork = timerElapsedSeconds({ ...base, timeZone: "America/New_York" }, later);
    const manila = timerElapsedSeconds({ ...base, timeZone: "Asia/Manila" }, later);
    assert.equal(newYork.seconds, 3600);
    assert.equal(newYork.capped, false);
    assert.equal(manila.capped, true);
    assert.equal(manila.seconds, 0);

    const now = new Date("2026-06-15T18:00:00.000Z");
    assert.equal(dateKeyInTimeZone(now, "Asia/Manila"), "2026-06-16");
    assert.equal(dateKeyInTimeZone(now, "America/New_York"), "2026-06-15");
    assert.equal(occurrenceDateAllowed("2026-06-16", "Asia/Manila", now), true);
    assert.equal(occurrenceDateAllowed("2026-06-15", "Asia/Manila", now), false);
    assert.equal(occurrenceDateAllowed("2026-06-15", "America/New_York", now), true);
    assert.equal(occurrenceDateAllowed("2026-06-16", "America/New_York", now), false);
    assert.equal(occurrenceDateAllowed("2020-01-01", "Asia/Manila", now), false);
    assert.equal(occurrenceDateAllowed("2026-06-16", "Not/AZone", now), false);
  });

  it("keeps a delayed lower sequence and rejects a reused sequence or a dropped one", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "counter",
      trackingFull: "100",
      trackingUnit: "reps",
      trackingStep: "1",
    });
    const first = applyDayProgress(created.data, created.habitId, today, {
      op: "increment",
      operationId: "19:tab-b",
      expectedRevision: 0,
    });
    assert.equal(first.ok, true);
    if (!first.ok) {
      return;
    }
    const delayed = applyDayProgress(first.data, created.habitId, today, {
      op: "increment",
      operationId: "18:tab-a",
      expectedRevision: 1,
    });
    assert.equal(delayed.ok, true);
    if (!delayed.ok) {
      return;
    }
    assert.equal(delayed.progress.amount, 2);
    const sameSequence = applyDayProgress(delayed.data, created.habitId, today, {
      op: "increment",
      operationId: "19:other-tab",
      expectedRevision: 2,
    });
    assert.equal(sameSequence.ok, false);
    const huge = applyDayProgress(delayed.data, created.habitId, today, {
      op: "increment",
      operationId: `${"9".repeat(40)}:overflow`,
      expectedRevision: 2,
    });
    assert.equal(huge.ok, false);
  });

  it("opens the next local day at local midnight and refuses a timezone hop", () => {
    const zones: Array<{ zone: string; midnightUtc: string; previous: string; next: string }> = [
      { zone: "Asia/Manila", midnightUtc: "2026-12-15T16:00:00.000Z", previous: "2026-12-15", next: "2026-12-16" },
      { zone: "UTC", midnightUtc: "2026-12-16T00:00:00.000Z", previous: "2026-12-15", next: "2026-12-16" },
      { zone: "America/New_York", midnightUtc: "2026-12-16T05:00:00.000Z", previous: "2026-12-15", next: "2026-12-16" },
      { zone: "Pacific/Kiritimati", midnightUtc: "2026-12-15T10:00:00.000Z", previous: "2026-12-15", next: "2026-12-16" },
      { zone: "Etc/GMT+12", midnightUtc: "2026-12-16T12:00:00.000Z", previous: "2026-12-15", next: "2026-12-16" },
    ];
    assert.equal(dateIsTodaySomewhere("2026-12-15", new Date("2026-12-15T16:00:00.000Z")), true);
    for (const sample of zones) {
      const now = new Date(sample.midnightUtc);
      assert.equal(dateKeyInTimeZone(now, sample.zone), sample.next, sample.zone);
      const opened = authorizeOccurrence({
        savedZone: sample.zone,
        requestedZone: sample.zone,
        dateKey: sample.next,
        latestDate: sample.previous,
        now,
      });
      assert.equal(opened.ok, true, sample.zone);
      if (dateIsTodaySomewhere(sample.previous, now)) {
        const data = createSeedData();
        data.completions.push({
          id: `done-${sample.zone}`,
          habitId: data.habits[0]!.id,
          date: sample.previous,
          expEarned: 10,
          streakBonusExp: 0,
          completedAt: now.toISOString(),
        });
        assert.equal(latestActivityDate(data), sample.previous);
        assert.match(openOccurrenceConflict(data, sample.next, now) ?? "", /still open/i);
      }
    }

    const manilaEvening = new Date("2026-12-15T14:00:00.000Z");
    assert.equal(dateKeyInTimeZone(manilaEvening, "Asia/Manila"), "2026-12-15");
    assert.equal(dateKeyInTimeZone(manilaEvening, "Pacific/Kiritimati"), "2026-12-16");
    const east = authorizeOccurrence({
      savedZone: "Asia/Manila",
      requestedZone: "Pacific/Kiritimati",
      dateKey: "2026-12-16",
      latestDate: "2026-12-15",
      now: manilaEvening,
    });
    assert.equal(east.ok, false);
    if (!east.ok) {
      assert.match(east.error, /today/i);
    }

    const afterManilaMorning = new Date("2026-12-15T18:00:00.000Z");
    assert.equal(dateKeyInTimeZone(afterManilaMorning, "Asia/Manila"), "2026-12-16");
    assert.equal(dateKeyInTimeZone(afterManilaMorning, "Etc/GMT+12"), "2026-12-15");
    const west = authorizeOccurrence({
      savedZone: "Asia/Manila",
      requestedZone: "Etc/GMT+12",
      dateKey: "2026-12-15",
      latestDate: "2026-12-16",
      now: afterManilaMorning,
    });
    assert.equal(west.ok, false);
    if (!west.ok) {
      assert.match(west.error, /settled/i);
    }
    const stayed = authorizeOccurrence({
      savedZone: "Asia/Manila",
      requestedZone: "Etc/GMT+12",
      dateKey: "2026-12-16",
      latestDate: "2026-12-16",
      now: afterManilaMorning,
    });
    assert.equal(stayed.ok, true);
    if (stayed.ok) {
      assert.equal(stayed.zone, "Asia/Manila");
      assert.equal(stayed.persistZone, null);
    }

    const invalid = authorizeOccurrence({
      savedZone: "Asia/Manila",
      requestedZone: "Not/AZone",
      dateKey: "2026-12-16",
      now: manilaEvening,
    });
    assert.equal(invalid.ok, false);

    const spring = authorizeOccurrence({
      savedZone: "America/New_York",
      requestedZone: "America/New_York",
      dateKey: "2026-03-08",
      latestDate: "2026-03-07",
      now: new Date("2026-03-08T05:00:00.000Z"),
    });
    assert.equal(spring.ok, true);
    const fall = authorizeOccurrence({
      savedZone: "America/New_York",
      requestedZone: "America/New_York",
      dateKey: "2026-11-01",
      latestDate: "2026-10-31",
      now: new Date("2026-11-01T04:00:00.000Z"),
    });
    assert.equal(fall.ok, true);

    const streakData = createSeedData();
    const habitId = streakData.habits[0]!.id;
    const beforeStreak = streakData.userProgress.currentStreak;
    const beforeCount = streakData.completions.length;
    const firstDay = applyCompleteHabitForToday(streakData, habitId, "2026-12-15");
    assert.equal(firstDay.ok, true);
    if (!firstDay.ok) {
      return;
    }
    const secondDay = applyCompleteHabitForToday(firstDay.data, habitId, "2026-12-16");
    assert.equal(secondDay.ok, true);
    if (!secondDay.ok) {
      return;
    }
    const settledDays = settleHabitDayProgress(secondDay.data, "2026-12-16").data;
    assert.equal(
      settledDays.completions.filter((entry) => entry.habitId === habitId).length,
      2 + streakData.completions.filter((entry) => entry.habitId === habitId).length,
    );
    assert.equal(settledDays.completions.length, beforeCount + 2);
    assert.equal(settledDays.userProgress.currentStreak, beforeStreak + 2);
    assert.equal(applyCompleteHabitForToday(settledDays, habitId, "2026-12-16").ok, false);

    const timer = authorizeOccurrence({
      savedZone: "Asia/Manila",
      requestedZone: "Asia/Manila",
      dateKey: "2026-12-15",
      latestDate: "2026-12-15",
      timerDate: "2026-12-15",
      now: new Date("2026-12-15T16:00:00.000Z"),
    });
    assert.equal(timer.ok, true);
    if (timer.ok) {
      assert.equal(timer.today, "2026-12-16");
    }
  });

  it("finishes a counter target by recording only the remainder and one full finish", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "counter",
      trackingFull: "50",
      trackingUnit: "reps",
      trackingStep: "10",
    });
    const stepped = applyDayProgress(created.data, created.habitId, today, {
      op: "increment",
      operationId: "1:set",
    });
    assert.equal(stepped.ok, true);
    if (!stepped.ok) {
      return;
    }
    assert.equal(stepped.progress.amount, 10);
    assert.equal(stepped.data.completions.some((entry) => entry.habitId === created.habitId), false);

    const finished = applyFinishTarget(stepped.data, created.habitId, today, {
      operationId: "2:finish",
      expectedRevision: stepped.progress.revision,
    });
    assert.equal(finished.ok, true);
    if (!finished.ok) {
      return;
    }
    assert.equal(finished.progress.amount, 50);
    assert.equal(finished.data.completions.filter((entry) => entry.habitId === created.habitId).length, 1);
    assert.notEqual(finished.completion.minimum, true);
    const counts = finishCountsByHabit(finished.data.completions, today).get(created.habitId);
    assert.equal(masteryExpFromFinishCounts(counts?.full ?? 0, counts?.minimum ?? 0), 10);

    const replay = applyFinishTarget(finished.data, created.habitId, today, {
      operationId: "2:finish",
      expectedRevision: 0,
    });
    assert.equal(replay.ok, true);
    if (!replay.ok) {
      return;
    }
    assert.equal(replay.progress.amount, 50);
    assert.equal(replay.data.completions.filter((entry) => entry.habitId === created.habitId).length, 1);

    const ahead = applyDayProgress(created.data, created.habitId, today, {
      op: "set",
      amount: 60,
      operationId: "1:ahead",
    });
    assert.equal(ahead.ok, true);
    if (!ahead.ok) {
      return;
    }
    const kept = applyFinishTarget(ahead.data, created.habitId, today, { operationId: "2:ahead" });
    assert.equal(kept.ok, true);
    if (!kept.ok) {
      return;
    }
    assert.equal(kept.progress.amount, 60);
  });

  it("upgrades a minimum finish when the attested target is reached", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      title: "Push-ups",
      difficulty: "easy",
      trackingKind: "counter",
      trackingFull: "50",
      trackingMinimum: "20",
      trackingUnit: "reps",
      trackingStep: "10",
    });
    const partial = applyDayProgress(created.data, created.habitId, today, {
      op: "set",
      amount: 20,
      operationId: "1:min",
    });
    assert.equal(partial.ok, true);
    if (!partial.ok) {
      return;
    }
    const minimum = applyCompleteHabitForToday(partial.data, created.habitId, today, { minimum: true });
    assert.equal(minimum.ok, true);
    if (!minimum.ok || !minimum.completion) {
      return;
    }
    assert.equal(minimum.completion.expEarned, getMinimumCompletionExp("easy"));
    const upgraded = applyFinishTarget(minimum.data, created.habitId, today, { operationId: "2:full" });
    assert.equal(upgraded.ok, true);
    if (!upgraded.ok) {
      return;
    }
    assert.equal(upgraded.progress.amount, 50);
    assert.equal(upgraded.data.completions.filter((entry) => entry.habitId === created.habitId).length, 1);
    assert.notEqual(upgraded.completion.minimum, true);
    assert.notEqual(upgraded.completion.expEarned, getMinimumCompletionExp("easy"));
    const counts = finishCountsByHabit(upgraded.data.completions, today).get(created.habitId);
    assert.equal(counts?.full, 1);
    assert.equal(counts?.minimum, 0);
    assert.equal(masteryExpFromFinishCounts(1, 0), 10);
  });

  it("finishes from zero, keeps a decimal remainder, and rejects a stale revision", () => {
    const today = getTodayDateKey();
    const counter = createMeasured(createSeedData(), {
      title: "Push-ups",
      trackingKind: "counter",
      trackingFull: "50",
      trackingUnit: "reps",
      trackingStep: "10",
    });
    const fromZero = applyFinishTarget(counter.data, counter.habitId, today, {
      operationId: "1:zero",
      expectedRevision: 0,
    });
    assert.equal(fromZero.ok, true);
    if (!fromZero.ok) {
      return;
    }
    assert.equal(fromZero.progress.amount, 50);
    assert.equal(fromZero.completion.minimum, undefined);
    assert.ok(
      fromZero.completion.expEarned === getDifficultyExp("easy")
        || fromZero.completion.expEarned === getDifficultyExp("easy") * 2,
    );
    assert.equal(fromZero.data.completions.filter((entry) => entry.habitId === counter.habitId).length, 1);

    const quantity = createMeasured(createSeedData(), {
      title: "Pages",
      trackingKind: "quantity",
      trackingFull: "2",
      trackingUnit: "pages",
      trackingStep: "0.5",
    });
    const partial = applyDayProgress(quantity.data, quantity.habitId, today, {
      op: "set",
      amount: 500,
      operationId: "1:half",
    });
    assert.equal(partial.ok, true);
    if (!partial.ok) {
      return;
    }
    const stale = applyFinishTarget(partial.data, quantity.habitId, today, {
      operationId: "2:stale",
      expectedRevision: 0,
    });
    assert.equal(stale.ok, false);
    assert.equal(partial.progress.amount, 500);
    assert.equal(partial.data.completions.some((entry) => entry.habitId === quantity.habitId), false);
    const filled = applyFinishTarget(partial.data, quantity.habitId, today, {
      operationId: "2:pages",
      expectedRevision: partial.progress.revision,
    });
    assert.equal(filled.ok, true);
    if (!filled.ok) {
      return;
    }
    assert.equal(filled.progress.amount, 2000);
    assert.notEqual(filled.completion.minimum, true);
  });

  it("does not invent time for a duration finish shortcut", () => {
    const today = getTodayDateKey();
    const created = createMeasured(createSeedData(), {
      trackingKind: "duration",
      trackingFull: "30",
      trackingUnit: "minutes",
      trackingStep: "1",
    });
    const refused = applyFinishTarget(created.data, created.habitId, today, { operationId: "1:time" });
    assert.equal(refused.ok, false);
  });
});
