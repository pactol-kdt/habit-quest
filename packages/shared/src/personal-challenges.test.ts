import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCreateHabit } from "./habit-crud-mutations.ts";
import { inclusiveDateSpan, shiftDateKey } from "./habit-lifecycle.ts";
import { masteryExpFromFinishCounts, finishCountsForHabit } from "./habit-mastery.ts";
import { applyCompleteHabitForToday, applyUncompleteHabitForToday } from "./habit-mutations.ts";
import {
  acceptSyncedPersonalChallenges,
  applyCancelPersonalChallenge,
  applyCreatePersonalChallenge,
  applyEditPersonalChallenge,
  challengeEndDate,
  normalizePersonalChallenges,
  personalChallengeDailyAverage,
  personalChallengePace,
  personalChallengeRecognition,
  scorePersonalChallenge,
  settlePersonalChallenges,
} from "./personal-challenges.ts";
import { createSeedData } from "./seed.ts";
import {
  applyDayProgress,
  applyTimerCommand,
  applyUpgradeMinimumToFull,
} from "./habit-tracking.ts";
import { emptyHabitFormValues } from "./utils.ts";
import type { Habit, HabitCompletion, HabitQuestData, HabitTrackingPeriod } from "./types.ts";

const NOW = "2026-12-15T00:00:00.000Z";
const TODAY = "2026-12-15";

function economy(data: HabitQuestData) {
  return {
    exp: data.userProgress.totalExp,
    coins: data.wallet.totalCoins,
    earned: data.wallet.lifetimeCoinsEarned,
    season: data.seasonPass.xp,
    freezes: data.rewardSystems.streakFreezes,
    official: data.challenges.map((entry) => [entry.id, entry.progress, entry.claimed]),
  };
}

function withHabit(patch: Parameters<typeof applyCreateHabit>[1] = {}) {
  const created = applyCreateHabit(createSeedData(), {
    ...emptyHabitFormValues(),
    title: "Read",
    tinyVersion: "One page",
    ...patch,
  });
  assert.equal(created.ok, true);
  if (!created.ok || !created.habit) {
    throw new Error("habit");
  }
  const habit: Habit = {
    ...created.habit,
    createdAt: "2026-12-01T00:00:00.000Z",
    schedulePeriods: [
      {
        id: "sched",
        effectiveFrom: "2026-12-01",
        recurrence: "daily",
        customDays: [],
        certainty: "recorded",
      },
    ],
    trackingPeriods: created.habit.trackingPeriods.map((period) => ({
      ...period,
      effectiveFrom: "2026-12-01",
    })),
  };
  const data: HabitQuestData = {
    ...created.data,
    habits: created.data.habits.map((entry) => (entry.id === habit.id ? habit : entry)),
  };
  return { data, habit };
}

function finish(habitId: string, date: string, minimum = false): HabitCompletion {
  return {
    id: `c-${habitId}-${date}${minimum ? "-min" : ""}`,
    habitId,
    date,
    expEarned: minimum ? 5 : 10,
    streakBonusExp: 0,
    completedAt: `${date}T12:00:00.000Z`,
    minimum: minimum || undefined,
  };
}

function addFinishes(data: HabitQuestData, rows: HabitCompletion[]) {
  return { ...data, completions: [...rows, ...data.completions] };
}

describe("personal challenges", () => {
  it("rejects invalid definitions and enforces limits", () => {
    const { data, habit } = withHabit();
    const base = {
      name: "Read ten times",
      kind: "completion" as const,
      habitIds: [habit.id],
      target: 3,
      startDate: TODAY,
      endDate: "2026-12-21",
    };
    assert.equal(inclusiveDateSpan(TODAY, "2026-12-21"), 7);
    assert.equal(challengeEndDate(TODAY, 7), "2026-12-21");
    assert.match(applyCreatePersonalChallenge(data, { ...base, name: " " }, NOW, TODAY).error ?? "", /Name/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, name: "x".repeat(81) }, NOW, TODAY).error ?? "", /80/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, description: "x".repeat(301) }, NOW, TODAY).error ?? "", /300/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, kind: "nope" as "completion" }, NOW, TODAY).error ?? "", /type/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, target: 0 }, NOW, TODAY).error ?? "", /whole number/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, target: -1 }, NOW, TODAY).error ?? "", /whole number/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, target: Number.NaN }, NOW, TODAY).error ?? "", /whole number/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, target: Number.POSITIVE_INFINITY }, NOW, TODAY).error ?? "", /whole number/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, target: 10_001 }, NOW, TODAY).error ?? "", /too large/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, startDate: "2026-12-14" }, NOW, TODAY).error ?? "", /before today/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, endDate: "2026-12-14" }, NOW, TODAY).error ?? "", /valid start/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, endDate: shiftDateKey(TODAY, 90) }, NOW, TODAY).error ?? "", /90/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, habitIds: [] }, NOW, TODAY).error ?? "", /habit/i);
    assert.match(applyCreatePersonalChallenge(data, { ...base, habitIds: ["missing"] }, NOW, TODAY).error ?? "", /not on this save/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, habitIds: [habit.id, habit.id] }, NOW, TODAY).error ?? "", /once/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, kind: "group", habitIds: [habit.id] }, NOW, TODAY).error ?? "", /2 to 10/);
    assert.match(applyCreatePersonalChallenge(data, { ...base, kind: "quantity", target: 1000, unit: "pages" }, NOW, TODAY).error ?? "", /measurement/);

    let open = data;
    for (let index = 0; index < 5; index += 1) {
      const created = applyCreatePersonalChallenge(
        open,
        { ...base, name: `Goal ${index}`, id: `pc_open_${index}` },
        NOW,
        TODAY,
      );
      assert.equal(created.ok, true);
      if (created.ok) {
        open = created.data;
      }
    }
    assert.match(applyCreatePersonalChallenge(open, { ...base, name: "Sixth", id: "pc_open_x" }, NOW, TODAY).error ?? "", /Five/);
    const replay = applyCreatePersonalChallenge(open, { ...base, name: "Goal 0", id: "pc_open_0" }, NOW, TODAY);
    assert.equal(replay.ok, true);
    if (replay.ok) {
      assert.equal(replay.data.personalChallenges?.length, 5);
    }
  });

  it("counts each finish once, including upgrades, and ignores days outside the period", () => {
    const { data, habit } = withHabit();
    const other = withHabit({ title: "Move" });
    const merged: HabitQuestData = {
      ...data,
      habits: [...data.habits.filter((entry) => entry.id !== other.habit.id), other.habit],
    };
    const created = applyCreatePersonalChallenge(merged, {
      id: "pc_reads_1",
      name: "Ten reads",
      kind: "completion",
      habitIds: [habit.id, other.habit.id],
      target: 3,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    const scoredData = addFinishes(created.data, [
      finish(habit.id, "2026-12-14"),
      finish(habit.id, TODAY, true),
      finish(habit.id, "2026-12-16"),
      finish(other.habit.id, "2026-12-16"),
      finish(habit.id, "2026-12-22"),
    ]);
    const score = scorePersonalChallenge(scoredData, created.challenge, "2026-12-16");
    assert.equal(score.progress, 3);
    assert.equal(score.status, "reached");
    const full = applyCreatePersonalChallenge(scoredData, {
      id: "pc_full_01",
      name: "Full only",
      kind: "full-finish",
      habitIds: [habit.id],
      target: 1,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(full.ok, true);
    if (!full.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(full.data, full.challenge, "2026-12-16").progress, 1);
    const upgraded = {
      ...full.data,
      completions: full.data.completions.map((entry) =>
        entry.habitId === habit.id && entry.date === TODAY ? { ...entry, minimum: undefined } : entry,
      ),
    };
    assert.equal(scorePersonalChallenge(upgraded, created.challenge, "2026-12-16").progress, 3);
    assert.equal(scorePersonalChallenge(upgraded, full.challenge, "2026-12-16").progress, 2);
    const undone = applyUncompleteHabitForToday(upgraded, habit.id, "2026-12-16");
    assert.equal(undone.ok, true);
    if (!undone.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(undone.data, created.challenge, "2026-12-16").progress, 2);
    const redone = addFinishes(undone.data, [finish(habit.id, "2026-12-16")]);
    assert.equal(scorePersonalChallenge(redone, created.challenge, "2026-12-16").progress, 3);
  });

  it("upgrades a real minimum finish without a second completion or extra mastery", () => {
    const { data, habit } = withHabit({
      title: "Pages",
      trackingKind: "quantity",
      trackingFull: "2",
      trackingMinimum: "1",
      trackingUnit: "pages",
      trackingStep: "1",
    });
    const progressed = applyDayProgress(data, habit.id, TODAY, { op: "set", amount: 2000, operationId: "1:set" });
    assert.equal(progressed.ok, true);
    if (!progressed.ok) {
      return;
    }
    const minimum = applyCompleteHabitForToday(progressed.data, habit.id, TODAY, { minimum: true });
    assert.equal(minimum.ok, true);
    if (!minimum.ok) {
      return;
    }
    const before = economy(minimum.data);
    const masteryBefore = masteryExpFromFinishCounts(
      finishCountsForHabit(minimum.data.completions, habit.id, TODAY).full,
      finishCountsForHabit(minimum.data.completions, habit.id, TODAY).minimum,
    );
    const challenge = applyCreatePersonalChallenge(minimum.data, {
      id: "pc_upgrade1",
      name: "Reads",
      kind: "completion",
      habitIds: [habit.id],
      target: 1,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    const fullGoal = applyCreatePersonalChallenge(challenge.ok ? challenge.data : minimum.data, {
      id: "pc_upgrade2",
      name: "Full reads",
      kind: "full-finish",
      habitIds: [habit.id],
      target: 1,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(challenge.ok, true);
    assert.equal(fullGoal.ok, true);
    if (!challenge.ok || !fullGoal.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(fullGoal.data, challenge.challenge, TODAY).progress, 1);
    assert.equal(scorePersonalChallenge(fullGoal.data, fullGoal.challenge, TODAY).progress, 0);
    const upgraded = applyUpgradeMinimumToFull(fullGoal.data, habit.id, TODAY);
    assert.equal(upgraded.ok, true);
    if (!upgraded.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(upgraded.data, challenge.challenge, TODAY).progress, 1);
    assert.equal(scorePersonalChallenge(upgraded.data, fullGoal.challenge, TODAY).progress, 1);
    assert.deepEqual(economy(upgraded.data).official, before.official);
    assert.equal(upgraded.data.wallet.totalCoins, before.coins);
    assert.equal(upgraded.data.seasonPass.xp, before.season);
    const counts = finishCountsForHabit(upgraded.data.completions, habit.id, TODAY);
    assert.equal(counts.full, 1);
    assert.equal(counts.minimum, 0);
    assert.equal(masteryExpFromFinishCounts(counts.full, counts.minimum), masteryBefore + 5);
    const downgraded = applyDayProgress(upgraded.data, habit.id, TODAY, {
      op: "set",
      amount: 1000,
      operationId: "2:down",
      confirm: "downgrade",
    });
    assert.equal(downgraded.ok, true);
    if (!downgraded.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(downgraded.data, challenge.challenge, TODAY).progress, 1);
    assert.equal(scorePersonalChallenge(downgraded.data, fullGoal.challenge, TODAY).progress, 0);
  });

  it("accumulates measured progress, ignores a running timer, and freezes a settled result", () => {
    const { data, habit } = withHabit({
      title: "Pages",
      trackingKind: "quantity",
      trackingFull: "2",
      trackingMinimum: "1",
      trackingUnit: "pages",
      trackingStep: "1",
    });
    const created = applyCreatePersonalChallenge(data, {
      id: "pc_pages01",
      name: "Read pages",
      kind: "quantity",
      habitIds: [habit.id],
      target: 3000,
      unit: "pages",
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    const logged = applyDayProgress(created.data, habit.id, TODAY, { op: "set", amount: 4500, operationId: "1:pages" });
    assert.equal(logged.ok, true);
    if (!logged.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(logged.data, created.challenge, TODAY).progress, 4500);
    assert.equal(scorePersonalChallenge(logged.data, created.challenge, TODAY).status, "reached");
    const reset = applyDayProgress(logged.data, habit.id, TODAY, { op: "reset", operationId: "2:reset" });
    assert.equal(reset.ok, true);
    if (!reset.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(reset.data, created.challenge, TODAY).progress, 0);
    const again = applyDayProgress(reset.data, habit.id, TODAY, { op: "set", amount: 1000, operationId: "3:again" });
    assert.equal(again.ok, true);
    if (!again.ok) {
      return;
    }
    const changedUnit: HabitTrackingPeriod = {
      id: "later",
      effectiveFrom: "2026-12-16",
      kind: "quantity",
      fullTarget: 2000,
      minimumTarget: 1000,
      unit: "km",
      step: 1000,
    };
    const mixed: HabitQuestData = {
      ...again.data,
      habits: again.data.habits.map((entry) =>
        entry.id === habit.id
          ? { ...entry, trackingPeriods: [...(entry.trackingPeriods ?? []), changedUnit] }
          : entry,
      ),
      dayProgress: [
        ...(again.data.dayProgress ?? []),
        {
          id: "p-km",
          habitId: habit.id,
          date: "2026-12-16",
          amount: 5000,
          trackingPeriodId: "later",
          revision: 1,
          operationIds: [],
          updatedAt: NOW,
        },
      ],
    };
    const mixedScore = scorePersonalChallenge(mixed, created.challenge, "2026-12-16");
    assert.equal(mixedScore.progress, 1000);
    assert.match(mixedScore.notice ?? "", /different unit/);

    const durationHabit = withHabit({
      title: "Study",
      trackingKind: "duration",
      trackingFull: "30",
      trackingUnit: "minutes",
      trackingStep: "1",
    });
    const durationData: HabitQuestData = {
      ...mixed,
      habits: [...mixed.habits, durationHabit.habit],
    };
    const study = applyCreatePersonalChallenge(durationData, {
      id: "pc_study01",
      name: "Study",
      kind: "duration",
      habitIds: [durationHabit.habit.id],
      target: 3600,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(study.ok, true);
    if (!study.ok) {
      return;
    }
    const started = applyTimerCommand(study.data, TODAY, {
      type: "start",
      habitId: durationHabit.habit.id,
      now: NOW,
      timeZone: "Asia/Manila",
    });
    assert.equal(started.ok, true);
    if (!started.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(started.data, study.challenge, TODAY).progress, 0);
    const saved: HabitQuestData = {
      ...started.data,
      activeTimer: null,
      dayProgress: [
        ...(started.data.dayProgress ?? []),
        {
          id: "p-study",
          habitId: durationHabit.habit.id,
          date: "2026-12-14",
          amount: 9999,
          trackingPeriodId: "old",
          revision: 1,
          operationIds: [],
          updatedAt: NOW,
        },
        {
          id: "p-study-2",
          habitId: durationHabit.habit.id,
          date: TODAY,
          amount: 1200,
          trackingPeriodId: "now",
          revision: 1,
          operationIds: [],
          updatedAt: NOW,
        },
      ],
    };
    assert.equal(scorePersonalChallenge(saved, study.challenge, TODAY).progress, 1200);
    const settled = settlePersonalChallenges(saved, "2026-12-22", "2026-12-22T00:00:00.000Z");
    const frozen = settled.data.personalChallenges?.find((entry) => entry.id === study.challenge.id);
    assert.equal(frozen?.settledOutcome, "expired");
    assert.equal(frozen?.settledProgress, 1200);
    const recovered: HabitQuestData = {
      ...settled.data,
      dayProgress: (settled.data.dayProgress ?? []).map((row) =>
        row.id === "p-study-2" ? { ...row, amount: 7200 } : row,
      ),
    };
    assert.equal(scorePersonalChallenge(recovered, frozen!, "2026-12-22").progress, 1200);
    const againSettle = settlePersonalChallenges(settled.data, "2026-12-23", "2026-12-23T00:00:00.000Z");
    assert.equal(againSettle.changed, false);
  });

  it("scores consistency and streaks inside the challenge window", () => {
    const { data, habit } = withHabit();
    const dates = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];
    const consistent = applyCreatePersonalChallenge(addFinishes(data, dates.map((date) => finish(habit.id, date))), {
      id: "pc_consist1",
      name: "Show up",
      kind: "consistency",
      habitIds: [habit.id],
      target: 80,
      startDate: TODAY,
      endDate: "2026-12-19",
    }, NOW, TODAY);
    assert.equal(consistent.ok, true);
    if (!consistent.ok) {
      return;
    }
    const during = scorePersonalChallenge(consistent.data, consistent.challenge, "2026-12-19");
    assert.equal(during.eligible, 5);
    assert.equal(during.progress, 100);
    assert.equal(during.met, true);
    const openToday = {
      ...consistent.data,
      completions: consistent.data.completions.filter((entry) => entry.date !== "2026-12-19"),
    };
    const unfinished = scorePersonalChallenge(openToday, consistent.challenge, "2026-12-19");
    assert.equal(unfinished.eligible, 4);
    assert.equal(unfinished.met, false);
    const closed = scorePersonalChallenge(consistent.data, consistent.challenge, "2026-12-20");
    assert.equal(closed.eligible, 5);
    assert.equal(closed.progress, 100);
    assert.equal(closed.status, "completed");

    const pausedHabit: Habit = {
      ...habit,
      pauseIntervals: [{ id: "pause", startedOn: "2026-12-17", endedOn: "2026-12-18" }],
    };
    const pausedData: HabitQuestData = {
      ...consistent.data,
      habits: consistent.data.habits.map((entry) => (entry.id === habit.id ? pausedHabit : entry)),
    };
    const paused = scorePersonalChallenge(pausedData, consistent.challenge, "2026-12-20");
    assert.ok((paused.eligible ?? 0) < 5);

    const unknownHabit: Habit = { ...habit, schedulePeriods: [] };
    const unknownData: HabitQuestData = {
      ...consistent.data,
      habits: consistent.data.habits.map((entry) => (entry.id === habit.id ? unknownHabit : entry)),
    };
    const unknown = scorePersonalChallenge(unknownData, consistent.challenge, "2026-12-20");
    assert.equal(unknown.eligible, 0);
    assert.equal(unknown.met, false);

    const short = applyCreatePersonalChallenge(data, {
      id: "pc_short01",
      name: "Too short",
      kind: "consistency",
      habitIds: [habit.id],
      target: 100,
      startDate: TODAY,
      endDate: "2026-12-18",
    }, NOW, TODAY);
    assert.equal(short.ok, false);

    const streak = applyCreatePersonalChallenge(addFinishes(data, [
      finish(habit.id, "2026-12-14"),
      finish(habit.id, TODAY),
      finish(habit.id, "2026-12-16"),
    ]), {
      id: "pc_streak01",
      name: "Keep going",
      kind: "streak",
      habitIds: [habit.id],
      target: 2,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(streak.ok, true);
    if (!streak.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(streak.data, streak.challenge, "2026-12-16").progress, 2);
    const broken = addFinishes(streak.data, []);
    const missed = scorePersonalChallenge(broken, streak.challenge, "2026-12-18");
    assert.equal(missed.progress, 2);
    assert.equal(missed.status, "reached");
    const tooLong = applyCreatePersonalChallenge(data, {
      id: "pc_streak99",
      name: "Impossible",
      kind: "streak",
      habitIds: [habit.id],
      target: 8,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.match(tooLong.error ?? "", /longer than the challenge/);
  });

  it("locks scoring fields after the start, settles once, and keeps rewards unchanged", () => {
    const { data, habit } = withHabit();
    const before = economy(data);
    const created = applyCreatePersonalChallenge(data, {
      id: "pc_lock001",
      name: "Morning reads",
      description: "Pages before noon",
      kind: "completion",
      habitIds: [habit.id],
      target: 2,
      startDate: "2026-12-16",
      endDate: "2026-12-22",
    }, NOW, TODAY);
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(created.data, created.challenge, TODAY).status, "scheduled");
    assert.deepEqual(economy(created.data), before);
    const renamed = applyEditPersonalChallenge(created.data, created.challenge.id, {
      name: "Evening reads",
      description: "After dinner",
      kind: "completion",
      habitIds: [habit.id],
      target: 4,
      startDate: "2026-12-16",
      endDate: "2026-12-22",
      expectedRevision: 1,
    }, NOW, TODAY);
    assert.equal(renamed.ok, true);
    if (!renamed.ok) {
      return;
    }
    assert.equal(renamed.challenge.target, 4);
    const started = applyEditPersonalChallenge(renamed.data, created.challenge.id, {
      name: "Locked name",
      description: "Still cosmetic",
      kind: "full-finish",
      habitIds: [habit.id],
      target: 9,
      startDate: TODAY,
      endDate: "2026-12-20",
      expectedRevision: renamed.challenge.revision,
    }, "2026-12-16T00:00:00.000Z", "2026-12-16");
    assert.equal(started.ok, false);
    const cosmetic = applyEditPersonalChallenge(renamed.data, created.challenge.id, {
      name: "Locked name",
      description: "Still cosmetic",
      kind: "completion",
      habitIds: [habit.id],
      target: renamed.challenge.target,
      startDate: renamed.challenge.startDate,
      endDate: renamed.challenge.endDate,
      expectedRevision: renamed.challenge.revision,
    }, "2026-12-16T00:00:00.000Z", "2026-12-16");
    assert.equal(cosmetic.ok, true);
    if (!cosmetic.ok) {
      return;
    }
    assert.equal(cosmetic.challenge.name, "Locked name");
    assert.equal(cosmetic.challenge.target, 4);
    const conflict = applyEditPersonalChallenge(cosmetic.data, created.challenge.id, {
      name: "Other",
      kind: "completion",
      habitIds: [habit.id],
      target: 4,
      startDate: cosmetic.challenge.startDate,
      endDate: cosmetic.challenge.endDate,
      expectedRevision: 1,
    }, "2026-12-16T00:00:00.000Z", "2026-12-16");
    assert.match(conflict.error ?? "", /somewhere else/);

    const logged = addFinishes(cosmetic.data, [
      finish(habit.id, "2026-12-16"),
      finish(habit.id, "2026-12-17"),
      finish(habit.id, "2026-12-18"),
      finish(habit.id, "2026-12-19"),
    ]);
    const below = scorePersonalChallenge(logged, cosmetic.challenge, "2026-12-18");
    assert.equal(below.progress, 3);
    assert.equal(below.status, "active");
    const met = scorePersonalChallenge(logged, cosmetic.challenge, "2026-12-19");
    assert.equal(met.status, "reached");
    const removed = {
      ...logged,
      completions: logged.completions.filter((entry) => entry.date !== "2026-12-19"),
    };
    assert.equal(scorePersonalChallenge(removed, cosmetic.challenge, "2026-12-19").status, "active");
    const settled = settlePersonalChallenges(logged, "2026-12-23", "2026-12-23T00:00:00.000Z");
    const frozen = settled.data.personalChallenges?.find((entry) => entry.id === created.challenge.id);
    assert.equal(frozen?.settledOutcome, "completed");
    assert.deepEqual(economy(settled.data), before);
    const edited = applyEditPersonalChallenge(settled.data, created.challenge.id, {
      name: "Rewrite history",
      kind: "completion",
      habitIds: [habit.id],
      target: 1,
      startDate: "2026-12-16",
      endDate: "2026-12-22",
    }, "2026-12-23T00:00:00.000Z", "2026-12-23");
    assert.match(edited.error ?? "", /settled/);
    const cancelled = applyCancelPersonalChallenge(settled.data, created.challenge.id, "2026-12-23T00:00:00.000Z", "2026-12-23");
    assert.match(cancelled.error ?? "", /settled/);
    const labels = personalChallengeRecognition(settled.data.personalChallenges ?? [], frozen!);
    assert.ok(labels.includes("First Personal Challenge"));

    const fresh = applyCreatePersonalChallenge(data, {
      id: "pc_cancel01",
      name: "Disposable",
      kind: "completion",
      habitIds: [habit.id],
      target: 1,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(fresh.ok, true);
    if (!fresh.ok) {
      return;
    }
    const dropped = applyCancelPersonalChallenge(fresh.data, fresh.challenge.id, NOW, TODAY, 1);
    assert.equal(dropped.ok, true);
    if (!dropped.ok) {
      return;
    }
    assert.equal(scorePersonalChallenge(dropped.data, dropped.challenge, TODAY).status, "cancelled");
    assert.deepEqual(economy(dropped.data), before);
  });

  it("keeps older guest challenges and drops malformed rows", () => {
    const normalized = normalizePersonalChallenges([
      {
        id: "pc_guest01",
        name: "Guest goal",
        description: "",
        kind: "completion",
        habitIds: ["habit_1"],
        target: 2,
        unit: "",
        startDate: TODAY,
        endDate: "2026-12-21",
        createdAt: NOW,
        updatedAt: NOW,
        cancelledAt: null,
        settledAt: null,
        settledProgress: null,
        settledOutcome: null,
        habitLabels: [{ id: "habit_1", title: "Read" }],
        templateKey: null,
        revision: 1,
      },
      { id: "bad", kind: "completion" },
      null,
    ]);
    assert.equal(normalized.length, 1);
    assert.equal(normalized[0]?.name, "Guest goal");
  });

  it("does not treat a rounded consistency percent as success", () => {
    const { data, habit } = withHabit();
    const dates = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"];
    const created = applyCreatePersonalChallenge(addFinishes(data, dates.map((date) => finish(habit.id, date))), {
      id: "pc_round01",
      name: "Almost",
      kind: "consistency",
      habitIds: [habit.id],
      target: 78,
      startDate: TODAY,
      endDate: "2026-12-23",
    }, NOW, TODAY);
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    const score = scorePersonalChallenge(created.data, created.challenge, "2026-12-24");
    assert.equal(score.eligible, 9);
    assert.equal(score.progress, 78);
    assert.equal(score.met, false);
    assert.equal(score.status, "expired");
  });

  it("keeps server scoring when a full save invents a result", () => {
    const { data, habit } = withHabit();
    const created = applyCreatePersonalChallenge(data, {
      id: "pc_sync001",
      name: "Read this week",
      kind: "completion",
      habitIds: [habit.id],
      target: 3,
      startDate: TODAY,
      endDate: "2026-12-21",
    }, NOW, TODAY);
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    const forged = {
      ...created.challenge,
      name: "Renamed",
      target: 1,
      revision: 99,
      settledAt: NOW,
      settledOutcome: "completed" as const,
      settledProgress: 3,
    };
    const kept = acceptSyncedPersonalChallenges({
      existing: [created.challenge],
      incoming: [forged],
      habits: data.habits,
      today: TODAY,
      initialSeed: false,
    });
    assert.equal(kept.length, 1);
    assert.equal(kept[0]?.target, 3);
    assert.equal(kept[0]?.settledAt, null);
    assert.equal(kept[0]?.name, "Renamed");
    assert.equal(kept[0]?.revision, 2);

    const seeded = acceptSyncedPersonalChallenges({
      existing: [],
      incoming: [{ ...created.challenge, settledAt: "2026-12-22T00:00:00.000Z", settledOutcome: "completed", settledProgress: 3 }],
      habits: data.habits,
      today: "2026-12-22",
      initialSeed: true,
    });
    assert.equal(seeded[0]?.settledOutcome, "completed");
    assert.equal(seeded[0]?.revision, 1);
  });

  it("does not turn one finish across a week into a daily quota", () => {
    const challenge = {
      kind: "completion" as const,
      target: 1,
      startDate: TODAY,
      endDate: "2026-12-21",
      unit: "",
    };
    assert.match(personalChallengeDailyAverage(challenge) ?? "", /Any day in this period/);
    assert.equal(personalChallengePace(challenge, 0, TODAY), null);
    assert.match(
      personalChallengePace({ ...challenge, target: 14 }, 0, TODAY) ?? "",
      /About 2 a day from here/,
    );
  });
});
