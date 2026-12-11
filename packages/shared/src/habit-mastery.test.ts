import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyArchiveHabit,
  applyPauseHabit,
  applyRestoreHabit,
  applyResumeHabit,
} from "./habit-crud-mutations.ts";
import { appendSchedulePeriod, describeHabitDay, individualHabitStreak, refreshHabitLifecycle, shiftDateKey } from "./habit-lifecycle.ts";
import {
  FULL_FINISH_MXP,
  LIFETIME_FINISH_MILESTONES,
  MASTERY_LEVEL_SEARCH_LIMIT,
  MASTERY_RANKS,
  MINIMUM_FINISH_MXP,
  VERIFIED_STREAK_MILESTONES,
  buildHabitCalendarMonth,
  cumulativeMasteryExpForLevel,
  finishCountsForHabit,
  habitMasterySnapshot,
  masteryExpFromFinishCounts,
  masteryExpToLeaveLevel,
  masteryMilestones,
  masteryProgressFromExp,
} from "./habit-mastery.ts";
import { applyCompleteHabitForToday, applyUncompleteHabitForToday } from "./habit-mutations.ts";
import { createSeedData } from "./seed.ts";
import type { Habit, HabitCompletion, HabitQuestData } from "./types.ts";
import { getDifficultyExp, getMinimumCompletionExp, getStreakStats } from "./utils.ts";

const RANK_MXP: Record<(typeof MASTERY_RANKS)[number]["id"], number> = {
  novice: 0,
  apprentice: 92,
  adept: 252,
  expert: 722,
  master: 1_392,
  grandmaster: 3_332,
  legend: 6_882,
};

/** v0.19.0 cumulative curve, kept only to prove existing MXP maps to the old level. */
function legacyCumulativeMasteryExp(level: number) {
  return level <= 1 ? 0 : 10 * level * (level - 1);
}

function legacyLevelFromExp(masteryExp: number) {
  let level = 1;
  while (level < 10_000 && legacyCumulativeMasteryExp(level + 1) <= masteryExp) {
    level += 1;
  }
  return level;
}

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "habit_daily",
    title: "Stretch",
    description: "",
    difficulty: "easy",
    recurrence: "daily",
    customDays: [],
    stackAfter: "",
    stackAfterHabitId: null,
    cueTime: null,
    cueContext: "",
    identityWhy: "",
    desiredFeeling: "",
    tinyVersion: "One breath",
    createdAt: "2026-06-01T08:00:00.000Z",
    updatedAt: "2026-06-01T08:00:00.000Z",
    archivedAt: null,
    pausedAt: null,
    pauseUntil: null,
    pauseIntervals: [],
    archiveIntervals: [],
    schedulePeriods: [
      {
        id: "schedule_1",
        effectiveFrom: "2026-06-01",
        recurrence: "daily",
        customDays: [],
        certainty: "recorded",
      },
    ],
    ...overrides,
  };
}

function withHabit(entry: Habit): HabitQuestData {
  const data = createSeedData();
  return { ...data, habits: [entry], completions: [] };
}

function completion(
  date: string,
  options: { minimum?: boolean; exp?: number; crit?: boolean; habitId?: string } = {},
): HabitCompletion {
  return {
    id: `c_${date}_${options.habitId ?? "habit_daily"}`,
    habitId: options.habitId ?? "habit_daily",
    date,
    expEarned: options.exp ?? (options.minimum ? 5 : 100),
    streakBonusExp: 0,
    completedAt: `${date}T12:00:00.000Z`,
    crit: options.crit,
    minimum: options.minimum || undefined,
  };
}

describe("mastery exp and levels", () => {
  it("starts a new habit at level 1 with zero MXP", () => {
    const progress = masteryProgressFromExp(0);
    assert.equal(progress.masteryExp, 0);
    assert.equal(progress.level, 1);
    assert.equal(progress.expIntoLevel, 0);
    assert.equal(progress.expForNextLevel, 20);
    assert.equal(progress.remainingExp, 20);
    assert.equal(progress.progressPercent, 0);
    assert.equal(progress.rank.id, "novice");
    assert.equal(progress.nextRank?.id, "apprentice");
    assert.equal(habitMasterySnapshot(habit(), [], "2026-06-01").lifetimeFinishes, 0);
  });

  it("awards 10 for a full finish and 5 for a minimum finish, once each", () => {
    assert.equal(FULL_FINISH_MXP, 10);
    assert.equal(MINIMUM_FINISH_MXP, 5);
    assert.equal(masteryExpFromFinishCounts(1, 0), 10);
    assert.equal(masteryExpFromFinishCounts(0, 1), 5);
    assert.equal(masteryExpFromFinishCounts(2, 3), 35);
    const counts = finishCountsForHabit(
      [completion("2026-06-01"), completion("2026-06-01", { minimum: true }), completion("2026-06-02", { minimum: true })],
      "habit_daily",
      "2026-06-03",
    );
    assert.deepEqual(counts, { full: 1, minimum: 1 });
  });

  it("recognizes older records that omit the minimum flag as full finishes", () => {
    const legacy = completion("2026-05-01");
    delete legacy.minimum;
    const counts = finishCountsForHabit([legacy], "habit_daily", "2026-06-01");
    assert.deepEqual(counts, { full: 1, minimum: 0 });
    assert.equal(masteryExpFromFinishCounts(counts.full, counts.minimum), 10);
  });

  it("keeps the published rank thresholds and the cumulative curve", () => {
    for (const rank of MASTERY_RANKS) {
      assert.equal(cumulativeMasteryExpForLevel(rank.minLevel), RANK_MXP[rank.id]);
      const progress = masteryProgressFromExp(RANK_MXP[rank.id]);
      assert.equal(progress.level, rank.minLevel);
      assert.equal(progress.rank.id, rank.id);
      assert.equal(progress.expIntoLevel, 0);
      assert.equal(progress.progressPercent, 0);
    }
    assert.equal(cumulativeMasteryExpForLevel(1), 0);
    assert.equal(cumulativeMasteryExpForLevel(2), 20);
    assert.equal(cumulativeMasteryExpForLevel(3), 42);
    assert.equal(cumulativeMasteryExpForLevel(4), 66);
    assert.equal(cumulativeMasteryExpForLevel(10), 252);
    assert.equal(cumulativeMasteryExpForLevel(20), 722);
    assert.equal(cumulativeMasteryExpForLevel(30), 1_392);
    assert.equal(cumulativeMasteryExpForLevel(50), 3_332);
    assert.equal(cumulativeMasteryExpForLevel(75), 6_882);
    assert.equal(masteryExpToLeaveLevel(1), 20);
    assert.equal(masteryExpToLeaveLevel(2), 22);
    assert.equal(masteryExpToLeaveLevel(75), 168);
  });

  it("handles the MXP immediately before and after each rank boundary", () => {
    const boundaries = [
      { level: 5, exp: 92, rank: "apprentice" },
      { level: 10, exp: 252, rank: "adept" },
      { level: 20, exp: 722, rank: "expert" },
      { level: 30, exp: 1_392, rank: "master" },
      { level: 50, exp: 3_332, rank: "grandmaster" },
      { level: 75, exp: 6_882, rank: "legend" },
    ] as const;
    for (const boundary of boundaries) {
      const before = masteryProgressFromExp(boundary.exp - 1);
      const exact = masteryProgressFromExp(boundary.exp);
      assert.equal(before.level, boundary.level - 1);
      assert.equal(before.remainingExp, 1);
      assert.notEqual(before.rank.id, boundary.rank);
      assert.equal(exact.level, boundary.level);
      assert.equal(exact.rank.id, boundary.rank);
      assert.equal(exact.expIntoLevel, 0);
      assert.equal(exact.progressPercent, 0);
    }
  });

  it("continues past Legend without a next rank", () => {
    const level76 = cumulativeMasteryExpForLevel(76);
    const progress = masteryProgressFromExp(level76);
    assert.equal(progress.level, 76);
    assert.equal(progress.rank.id, "legend");
    assert.equal(progress.nextRank, null);
    assert.equal(progress.expToNextRank, null);
    assert.equal(progress.expIntoLevel, 0);
    assert.equal(progress.expForNextLevel, masteryExpToLeaveLevel(76));
    assert.equal(progress.expForNextLevel, 170);
    assert.equal(progress.progressPercent, 0);
    const huge = masteryProgressFromExp(Number.MAX_SAFE_INTEGER);
    assert.equal(huge.level, MASTERY_LEVEL_SEARCH_LIMIT);
    assert.equal(huge.rank.id, "legend");
    assert.equal(huge.nextRank, null);
    assert.equal(huge.remainingExp, 0);
    assert.equal(huge.progressPercent, 100);
    assert.equal(huge.expForNextLevel, huge.expIntoLevel);
    assert.ok(huge.progressPercent <= 100);
  });

  it("rejects invalid numbers instead of producing NaN or a negative level", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -20, -0]) {
      const progress = masteryProgressFromExp(value);
      assert.equal(progress.level, 1);
      assert.equal(progress.masteryExp, 0);
      assert.equal(progress.progressPercent, 0);
      assert.ok(Number.isFinite(progress.progressPercent));
      assert.ok(progress.level >= 1);
    }
    assert.equal(masteryExpFromFinishCounts(Number.NaN, Number.POSITIVE_INFINITY), 0);
    assert.equal(masteryExpFromFinishCounts(-4, 2), 10);
    assert.equal(masteryExpFromFinishCounts(1.9, 0.2), 10);
  });

  it("matches the published boundaries and keeps the level formula consistent", () => {
    const samples = [
      { exp: 0, level: 1, rank: "novice" },
      { exp: 19, level: 1, rank: "novice" },
      { exp: 20, level: 2, rank: "novice" },
      { exp: 41, level: 2, rank: "novice" },
      { exp: 42, level: 3, rank: "novice" },
      { exp: 91, level: 4, rank: "novice" },
      { exp: 92, level: 5, rank: "apprentice" },
      { exp: 6_881, level: 74, rank: "grandmaster" },
      { exp: 6_882, level: 75, rank: "legend" },
    ] as const;
    let previousLevel = 0;
    for (const sample of samples) {
      const progress = masteryProgressFromExp(sample.exp);
      assert.equal(progress.level, sample.level);
      assert.equal(progress.rank.id, sample.rank);
      assert.ok(progress.level >= previousLevel);
      previousLevel = progress.level;
      assert.ok(progress.progressPercent >= 0 && progress.progressPercent <= 100);
      if (sample.exp === cumulativeMasteryExpForLevel(sample.level)) {
        assert.equal(progress.expIntoLevel, 0);
        assert.equal(progress.progressPercent, 0);
      }
    }

    for (let level = 1; level <= 120; level += 1) {
      const floor = cumulativeMasteryExpForLevel(level);
      const next = cumulativeMasteryExpForLevel(level + 1);
      assert.equal(next - floor, masteryExpToLeaveLevel(level));
      assert.equal(masteryProgressFromExp(floor).level, level);
      if (level > 1) {
        assert.equal(masteryProgressFromExp(floor - 1).level, level - 1);
      }
      const progress = masteryProgressFromExp(floor);
      assert.equal(progress.remainingExp, progress.expForNextLevel);
      assert.equal(progress.expToNextRank, progress.nextRank
        ? cumulativeMasteryExpForLevel(progress.nextRank.minLevel) - floor
        : null);
    }
  });

  it("keeps lifetime MXP and raises derived levels for existing totals", () => {
    const rows = [
      { mxp: 100, previous: 3, next: 5 },
      { mxp: 200, previous: 5, next: 8 },
      { mxp: 500, previous: 7, next: 15 },
      { mxp: 900, previous: 10, next: 22 },
      { mxp: 1_000, previous: 10, next: 24 },
      { mxp: 2_000, previous: 14, next: 37 },
      { mxp: 5_000, previous: 22, next: 62 },
      { mxp: 10_000, previous: 32, next: 91 },
    ];
    for (const row of rows) {
      assert.equal(legacyLevelFromExp(row.mxp), row.previous);
      assert.equal(masteryProgressFromExp(row.mxp).level, row.next);
      assert.equal(masteryProgressFromExp(row.mxp).masteryExp, row.mxp);
    }
    assert.equal(masteryExpFromFinishCounts(10, 0), 100);
    assert.equal(masteryExpFromFinishCounts(0, 20), 100);
  });

  it("reaches each rank from full finishes without using elapsed time", () => {
    const finishes = [0, 10, 26, 73, 140, 334, 689];
    MASTERY_RANKS.forEach((rank, index) => {
      const needed = Math.ceil(cumulativeMasteryExpForLevel(rank.minLevel) / FULL_FINISH_MXP);
      assert.equal(needed, finishes[index]);
      const progress = masteryProgressFromExp(needed * FULL_FINISH_MXP);
      assert.ok(progress.level >= rank.minLevel);
      if (needed > 0) {
        assert.ok(masteryProgressFromExp((needed - 1) * FULL_FINISH_MXP).level < rank.minLevel);
      }
    });
    const legendFinishes = 689;
    assert.equal(Math.ceil(legendFinishes / 5), 138);
    assert.equal(Math.ceil(legendFinishes / 3), 230);
    assert.equal(legendFinishes, 689);
  });

  it("derives a ten-year daily history without dropping finishes", () => {
    const records: HabitCompletion[] = [];
    let date = "2016-01-01";
    for (let index = 0; index < 3_650; index += 1) {
      records.push(completion(date, { habitId: "habit_daily" }));
      date = shiftDateKey(date, 1);
    }
    const started = Date.now();
    const snapshot = habitMasterySnapshot(
      habit({
        createdAt: "2016-01-01T00:00:00.000Z",
        schedulePeriods: [
          {
            id: "schedule_long",
            effectiveFrom: "2016-01-01",
            recurrence: "daily",
            customDays: [],
            certainty: "recorded",
          },
        ],
      }),
      records,
      records[records.length - 1]!.date,
    );
    const elapsed = Date.now() - started;
    assert.equal(snapshot.lifetimeFinishes, 3_650);
    assert.equal(snapshot.fullFinishCount, 3_650);
    assert.equal(snapshot.progress.masteryExp, 36_500);
    assert.equal(snapshot.progress.level, masteryProgressFromExp(36_500).level);
    assert.ok(snapshot.progress.level > 75);
    assert.ok(elapsed < 2_000, `ten-year snapshot took ${elapsed}ms`);
  });

  it("ignores difficulty, critical hits, and character EXP on the same records", () => {
    const hard = habit({ difficulty: "hard" });
    const easy = habit({ difficulty: "easy" });
    const records = [completion("2026-06-01", { exp: 500, crit: true })];
    const hardSnap = habitMasterySnapshot(hard, records, "2026-06-02");
    const easySnap = habitMasterySnapshot(easy, records, "2026-06-02");
    assert.equal(hardSnap.progress.masteryExp, 10);
    assert.equal(easySnap.progress.masteryExp, 10);
    assert.equal(records[0]!.expEarned, 500);
  });
});

describe("mastery from completion and undo", () => {
  it("awards MXP once, removes it on undo, and restores it without doubling", () => {
    const data = withHabit(habit({ difficulty: "hard" }));
    const beforeExp = data.userProgress.totalExp;
    const beforeCoins = data.wallet.totalCoins;
    const full = applyCompleteHabitForToday(data, "habit_daily", "2026-06-01");
    assert.equal(full.ok, true);
    if (!full.ok || !full.completion) {
      return;
    }
    assert.ok(full.completion.expEarned >= getDifficultyExp("hard"));
    assert.equal(habitMasterySnapshot(habit({ difficulty: "hard" }), full.data.completions, "2026-06-01").progress.masteryExp, 10);
    assert.equal(full.data.userProgress.totalExp, beforeExp);
    assert.equal(full.data.wallet.totalCoins, beforeCoins);

    const undone = applyUncompleteHabitForToday(full.data, "habit_daily", "2026-06-01");
    assert.equal(undone.ok, true);
    if (!undone.ok) {
      return;
    }
    assert.equal(habitMasterySnapshot(habit({ difficulty: "hard" }), undone.data.completions, "2026-06-01").progress.masteryExp, 0);

    const redone = applyCompleteHabitForToday(undone.data, "habit_daily", "2026-06-01");
    assert.equal(redone.ok, true);
    if (!redone.ok) {
      return;
    }
    assert.equal(habitMasterySnapshot(habit({ difficulty: "hard" }), redone.data.completions, "2026-06-01").progress.masteryExp, 10);
    assert.equal(redone.data.completions.length, 1);
  });

  it("keeps a minimum finish at 5 MXP while character EXP stays on the difficulty ratio", () => {
    const entry = habit({ difficulty: "hard", tinyVersion: "One stretch" });
    const done = applyCompleteHabitForToday(withHabit(entry), "habit_daily", "2026-06-02", { minimum: true });
    assert.equal(done.ok, true);
    if (!done.ok || !done.completion) {
      return;
    }
    assert.equal(done.completion.minimum, true);
    assert.equal(done.completion.crit, undefined);
    assert.equal(done.completion.expEarned, getMinimumCompletionExp("hard"));
    const snap = habitMasterySnapshot(entry, done.data.completions, "2026-06-02");
    assert.equal(snap.progress.masteryExp, 5);
    assert.equal(snap.minimumFinishCount, 1);
    assert.equal(snap.fullFinishCount, 0);
  });

  it("does not change mastery when the same save is read again", () => {
    const records = [completion("2026-06-01"), completion("2026-06-02", { minimum: true })];
    const entry = habit();
    const first = habitMasterySnapshot(entry, records, "2026-06-03");
    const second = habitMasterySnapshot(entry, records, "2026-06-03");
    assert.deepEqual(second, first);
    assert.equal(records.length, 2);
  });

  it("keeps mastery across archive, restore, pause, and resume", () => {
    const entry = habit();
    let data = withHabit(entry);
    const done = applyCompleteHabitForToday(data, "habit_daily", "2026-06-02");
    assert.equal(done.ok, true);
    if (!done.ok) {
      return;
    }
    data = done.data;
    const archived = applyArchiveHabit(data, "habit_daily", "2026-06-03");
    assert.equal(archived.ok, true);
    if (!archived.ok || !archived.habit) {
      return;
    }
    assert.equal(habitMasterySnapshot(archived.habit, archived.data.completions, "2026-06-03").progress.masteryExp, 10);
    const restored = applyRestoreHabit(archived.data, "habit_daily", "2026-06-04");
    assert.equal(restored.ok, true);
    if (!restored.ok || !restored.habit) {
      return;
    }
    assert.equal(habitMasterySnapshot(restored.habit, restored.data.completions, "2026-06-04").progress.masteryExp, 10);

    const paused = applyPauseHabit(restored.data, "habit_daily", "2026-06-08", "2026-06-04");
    assert.equal(paused.ok, true);
    if (!paused.ok || !paused.habit) {
      return;
    }
    assert.equal(habitMasterySnapshot(paused.habit, paused.data.completions, "2026-06-04").progress.masteryExp, 10);
    const resumed = applyResumeHabit(paused.data, "habit_daily", "2026-06-05");
    assert.equal(resumed.ok, true);
    if (!resumed.ok || !resumed.habit) {
      return;
    }
    assert.equal(habitMasterySnapshot(resumed.habit, resumed.data.completions, "2026-06-05").progress.masteryExp, 10);
  });

  it("does not grant MXP for a future-dated record", () => {
    const counts = finishCountsForHabit([completion("2026-06-10")], "habit_daily", "2026-06-01");
    assert.deepEqual(counts, { full: 0, minimum: 0 });
  });
});

describe("individual streaks", () => {
  it("counts full and minimum finishes and skips a paused day", () => {
    const entry = habit({
      pauseIntervals: [{ id: "p1", startedOn: "2026-06-02", endedOn: "2026-06-03" }],
    });
    const records = [completion("2026-06-01"), completion("2026-06-03", { minimum: true })];
    assert.deepEqual(individualHabitStreak(entry, records, "2026-06-03"), { current: 2, best: 2 });
    assert.equal(getStreakStats(records, "2026-06-03").currentStreak, 1);
  });

  it("breaks on a missed scheduled day and skips unscheduled weekdays", () => {
    const weekly = habit({
      recurrence: "weekly",
      customDays: [1],
      schedulePeriods: [
        {
          id: "schedule_week",
          effectiveFrom: "2026-06-01",
          recurrence: "weekly",
          customDays: [1],
          certainty: "recorded",
        },
      ],
    });
    const records = [completion("2026-06-01"), completion("2026-06-08")];
    assert.deepEqual(individualHabitStreak(weekly, records, "2026-06-16"), { current: 0, best: 2 });
    assert.equal(describeHabitDay(weekly, "2026-06-02", null, "2026-06-16").summary, "unscheduled");
    assert.equal(describeHabitDay(weekly, "2026-06-15", null, "2026-06-16").summary, "missed");
  });

  it("follows a custom weekday schedule", () => {
    const custom = habit({
      recurrence: "custom",
      customDays: [2, 4],
      schedulePeriods: [
        {
          id: "schedule_custom",
          effectiveFrom: "2026-06-01",
          recurrence: "custom",
          customDays: [2, 4],
          certainty: "recorded",
        },
      ],
    });
    const records = [completion("2026-06-02"), completion("2026-06-04")];
    assert.deepEqual(individualHabitStreak(custom, records, "2026-06-12"), { current: 0, best: 2 });
    assert.equal(describeHabitDay(custom, "2026-06-11", null, "2026-06-12").summary, "missed");
  });

  it("skips archived days and does not let them break the streak", () => {
    const entry = habit({
      archiveIntervals: [{ id: "a1", startedOn: "2026-06-02", endedOn: "2026-06-04" }],
    });
    const records = [completion("2026-06-01"), completion("2026-06-04")];
    assert.deepEqual(individualHabitStreak(entry, records, "2026-06-04"), { current: 2, best: 2 });
    assert.equal(describeHabitDay(entry, "2026-06-03", null, "2026-06-04").summary, "archived");
  });

  it("skips a manual pause and an automatic resume without rewriting the finish", () => {
    const data = withHabit(habit());
    const done = applyCompleteHabitForToday(data, "habit_daily", "2026-06-01");
    assert.equal(done.ok, true);
    if (!done.ok) {
      return;
    }
    const paused = applyPauseHabit(done.data, "habit_daily", null, "2026-06-02");
    assert.equal(paused.ok, true);
    if (!paused.ok || !paused.habit) {
      return;
    }
    const resumed = applyResumeHabit(paused.data, "habit_daily", "2026-06-04");
    assert.equal(resumed.ok, true);
    if (!resumed.ok || !resumed.habit) {
      return;
    }
    assert.equal(describeHabitDay(resumed.habit, "2026-06-02", null, "2026-06-04").summary, "paused");
    assert.equal(describeHabitDay(resumed.habit, "2026-06-03", null, "2026-06-04").summary, "paused");
    assert.deepEqual(individualHabitStreak(resumed.habit, resumed.data.completions, "2026-06-04"), {
      current: 1,
      best: 1,
    });

    const timed = applyPauseHabit(withHabit(habit()), "habit_daily", "2026-06-05", "2026-06-02");
    assert.equal(timed.ok, true);
    if (!timed.ok || !timed.habit) {
      return;
    }
    const auto = refreshHabitLifecycle(timed.habit, "2026-06-05");
    assert.equal(auto.pausedAt, null);
    assert.equal(describeHabitDay(auto, "2026-06-04", null, "2026-06-05").summary, "paused");
    assert.equal(describeHabitDay(auto, "2026-06-05", null, "2026-06-05").summary, "today-pending");
  });

  it("treats a same-day pause and resume as still due", () => {
    const paused = applyPauseHabit(withHabit(habit()), "habit_daily", null, "2026-06-02");
    assert.equal(paused.ok, true);
    if (!paused.ok) {
      return;
    }
    const resumed = applyResumeHabit(paused.data, "habit_daily", "2026-06-02");
    assert.equal(resumed.ok, true);
    if (!resumed.ok || !resumed.habit) {
      return;
    }
    assert.equal(describeHabitDay(resumed.habit, "2026-06-02", null, "2026-06-02").summary, "today-pending");
  });

  it("does not treat an unknown schedule day as a verified streak, even with a finish", () => {
    const entry = habit({
      schedulePeriods: [
        {
          id: "schedule_late",
          effectiveFrom: "2026-06-04",
          recurrence: "daily",
          customDays: [],
          certainty: "recorded",
        },
      ],
    });
    const records = [completion("2026-06-02"), completion("2026-06-04")];
    assert.equal(describeHabitDay(entry, "2026-06-02", records[0]!, "2026-06-05").summary, "full-unverified");
    assert.equal(describeHabitDay(entry, "2026-06-02", records[0]!, "2026-06-05").streak, "break");
    assert.deepEqual(individualHabitStreak(entry, records, "2026-06-05"), { current: 1, best: 1 });
    const snap = habitMasterySnapshot(entry, records, "2026-06-05", "all");
    assert.equal(snap.lifetimeFinishes, 2);
    assert.equal(snap.progress.masteryExp, 20);
    assert.equal(snap.consistency.completedEligible, 1);
    assert.equal(snap.consistency.unknown > 0, true);
  });

  it("does not break the streak on an unfinished today or on a future date", () => {
    const entry = habit();
    const records = [completion("2026-06-01"), completion("2026-06-02")];
    assert.deepEqual(individualHabitStreak(entry, records, "2026-06-03"), { current: 2, best: 2 });
    assert.equal(describeHabitDay(entry, "2026-06-03", null, "2026-06-03").summary, "today-pending");
    assert.equal(describeHabitDay(entry, "2026-06-04", null, "2026-06-03").summary, "future");
    assert.equal(describeHabitDay(entry, "2026-06-04", completion("2026-06-04"), "2026-06-03").streak, "skip");
  });

  it("includes a finished today in the current streak", () => {
    const entry = habit();
    const records = [completion("2026-06-01"), completion("2026-06-02")];
    assert.deepEqual(individualHabitStreak(entry, records, "2026-06-02"), { current: 2, best: 2 });
  });

  it("keeps the best streak after a later miss", () => {
    const entry = habit();
    const records = [completion("2026-06-01"), completion("2026-06-02"), completion("2026-06-03"), completion("2026-06-05")];
    assert.deepEqual(individualHabitStreak(entry, records, "2026-06-05"), { current: 1, best: 3 });
  });

  it("does not let a schedule edit rewrite the earlier period", () => {
    const entry = habit();
    const edited: Habit = {
      ...entry,
      recurrence: "weekly",
      customDays: [3],
      schedulePeriods: appendSchedulePeriod(
        { ...entry, schedulePeriods: appendSchedulePeriod(entry, "weekly", [1], "2026-06-08") },
        "weekly",
        [3],
        "2026-06-08",
      ),
    };
    assert.equal(describeHabitDay(edited, "2026-06-02", null, "2026-06-10").summary, "missed");
    assert.equal(describeHabitDay(edited, "2026-06-08", null, "2026-06-10").summary, "unscheduled");
    assert.equal(describeHabitDay(edited, "2026-06-10", null, "2026-06-10").summary, "today-pending");
  });

  it("still counts a recent finish when the habit is older than the old 800-day walk", () => {
    const entry = habit({
      createdAt: "2024-01-01T08:00:00.000Z",
      schedulePeriods: [
        {
          id: "schedule_long",
          effectiveFrom: "2024-01-01",
          recurrence: "daily",
          customDays: [],
          certainty: "recorded",
        },
      ],
    });
    assert.deepEqual(individualHabitStreak(entry, [completion("2026-06-01")], "2026-06-01"), {
      current: 1,
      best: 1,
    });
  });
});

describe("historical consistency", () => {
  it("uses completed and missed eligible days only", () => {
    const entry = habit({
      pauseIntervals: [{ id: "p1", startedOn: "2026-06-03", endedOn: "2026-06-04" }],
    });
    const records = [completion("2026-06-01"), completion("2026-06-02", { minimum: true })];
    const snap = habitMasterySnapshot(entry, records, "2026-06-05", "all");
    assert.equal(snap.consistency.completedEligible, 2);
    assert.equal(snap.consistency.missed, 1);
    assert.equal(snap.consistency.knownEligible, 3);
    assert.equal(snap.consistency.paused, 1);
    assert.equal(snap.consistency.percent, 66.7);
    assert.equal(snap.consistency.todayStatus, "open");
    assert.equal(snap.consistency.includesToday, true);
    assert.equal(snap.lifetimeFinishes, 2);
  });

  it("includes a finished today and excludes an unfinished today", () => {
    const entry = habit();
    const open = habitMasterySnapshot(entry, [completion("2026-06-01")], "2026-06-02", "all");
    assert.equal(open.consistency.todayStatus, "open");
    assert.equal(open.consistency.completedEligible, 1);
    assert.equal(open.consistency.missed, 0);
    const closed = habitMasterySnapshot(entry, [completion("2026-06-01"), completion("2026-06-02")], "2026-06-02", "all");
    assert.equal(closed.consistency.todayStatus, "included");
    assert.equal(closed.consistency.completedEligible, 2);
    assert.equal(closed.consistency.percent, 100);
  });

  it("is unavailable when the range has no eligible occurrences", () => {
    const paused = habit({
      pausedAt: "2026-06-01T08:00:00.000Z",
      pauseUntil: null,
      pauseIntervals: [{ id: "p1", startedOn: "2026-06-01", endedOn: null }],
    });
    const snap = habitMasterySnapshot(paused, [], "2026-06-03", "all");
    assert.equal(snap.consistency.knownEligible, 0);
    assert.equal(snap.consistency.percent, null);
    const fresh = habitMasterySnapshot(habit(), [], "2026-06-01", "30");
    assert.equal(fresh.consistency.percent, null);
    assert.equal(fresh.consistency.todayStatus, "open");
  });

  it("does not let a finish on an unknown, paused, or archived day inflate consistency", () => {
    const entry = habit({
      schedulePeriods: [
        {
          id: "schedule_late",
          effectiveFrom: "2026-06-04",
          recurrence: "daily",
          customDays: [],
          certainty: "recorded",
        },
      ],
      pauseIntervals: [{ id: "p1", startedOn: "2026-06-04", endedOn: "2026-06-05" }],
      archiveIntervals: [{ id: "a1", startedOn: "2026-06-05", endedOn: "2026-06-06" }],
    });
    const records = [completion("2026-06-02"), completion("2026-06-04"), completion("2026-06-05")];
    const snap = habitMasterySnapshot(entry, records, "2026-06-06", "all");
    assert.equal(snap.lifetimeFinishes, 3);
    assert.equal(snap.consistency.completedEligible, 0);
    assert.equal(snap.consistency.paused >= 1, true);
    assert.equal(snap.consistency.archived >= 1, true);
    assert.equal(snap.consistency.unknown >= 1, true);
    assert.equal(describeHabitDay(entry, "2026-06-02", records[0]!, "2026-06-06").finish, "full");
    assert.equal(describeHabitDay(entry, "2026-06-04", records[1]!, "2026-06-06").finish, "full");
  });

  it("keeps a 30-day window on an explicit local boundary, including month and year rollover", () => {
    const entry = habit({
      createdAt: "2025-11-01T08:00:00.000Z",
      schedulePeriods: [
        {
          id: "schedule_year",
          effectiveFrom: "2025-11-01",
          recurrence: "daily",
          customDays: [],
          certainty: "recorded",
        },
      ],
    });
    const snap = habitMasterySnapshot(
      entry,
      [completion("2025-12-02"), completion("2025-12-03")],
      "2026-01-01",
      "30",
    );
    assert.equal(snap.consistency.start, "2025-12-03");
    assert.equal(snap.consistency.end, "2026-01-01");
    assert.equal(snap.consistency.completedEligible, 1);
    assert.equal(snap.consistency.includesToday, true);
  });

  it("uses 90 local dates ending today", () => {
    const entry = habit({
      createdAt: "2025-01-01T08:00:00.000Z",
      schedulePeriods: [
        {
          id: "schedule_long",
          effectiveFrom: "2025-01-01",
          recurrence: "daily",
          customDays: [],
          certainty: "recorded",
        },
      ],
    });
    const snap = habitMasterySnapshot(entry, [completion("2026-03-04"), completion("2026-03-05")], "2026-06-02", "90");
    assert.equal(snap.consistency.start, "2026-03-05");
    assert.equal(snap.consistency.end, "2026-06-02");
    assert.equal(snap.consistency.completedEligible, 1);
  });

  it("counts a leap day as its own scheduled occurrence", () => {
    const entry = habit({
      createdAt: "2024-02-27T08:00:00.000Z",
      schedulePeriods: [
        {
          id: "schedule_leap",
          effectiveFrom: "2024-02-27",
          recurrence: "daily",
          customDays: [],
          certainty: "recorded",
        },
      ],
    });
    const records = [completion("2024-02-28"), completion("2024-02-29"), completion("2024-03-02")];
    const snap = habitMasterySnapshot(entry, records, "2024-03-02", "all");
    assert.equal(snap.consistency.completedEligible, 3);
    assert.equal(snap.consistency.missed, 2);
    assert.equal(describeHabitDay(entry, "2024-02-29", records[1]!, "2024-03-02").summary, "full");
  });
});

describe("calendar and milestones", () => {
  it("shows a finish on an unknown day without calling the schedule known", () => {
    const entry = habit({
      schedulePeriods: [
        {
          id: "schedule_late",
          effectiveFrom: "2026-06-20",
          recurrence: "daily",
          customDays: [],
          certainty: "recorded",
        },
      ],
    });
    const month = buildHabitCalendarMonth(entry, [completion("2026-06-02")], "2026-06-21", 2026, 6);
    assert.ok(month);
    const cells = month!.weeks.flat();
    const unknownFinish = cells.find((cell) => cell.date === "2026-06-02");
    const future = cells.find((cell) => cell.date === "2026-06-22");
    const leapCheck = buildHabitCalendarMonth(entry, [], "2026-06-21", 2024, 2);
    assert.equal(unknownFinish?.facts.finish, "full");
    assert.equal(unknownFinish?.facts.context, "unknown");
    assert.equal(future?.facts.summary, "future");
    assert.equal(leapCheck?.weeks.flat().some((cell) => cell.date === "2024-02-29" && cell.inMonth), true);
    assert.equal(buildHabitCalendarMonth(entry, [], "2026-06-21", 2026, 13), null);
  });

  it("derives milestones from finishes, best streak, and rank, and drops them when the record is gone", () => {
    const reached = masteryMilestones({ lifetimeFinishes: 10, bestStreak: 7, level: 5 });
    assert.equal(reached.achieved.some((entry) => entry.id === "finishes-10"), true);
    assert.equal(reached.achieved.some((entry) => entry.id === "streak-7"), true);
    assert.equal(reached.achieved.some((entry) => entry.id === "rank-5"), true);
    assert.equal(reached.nextFinish?.target, 25);
    assert.equal(reached.nextStreak?.target, 14);
    assert.equal(reached.nextRank?.label, "Adept");
    const undone = masteryMilestones({ lifetimeFinishes: 9, bestStreak: 2, level: 4 });
    assert.equal(undone.achieved.some((entry) => entry.id === "finishes-10"), false);
    assert.equal(undone.achieved.some((entry) => entry.id === "streak-7"), false);
    assert.equal(undone.nextFinish?.target, 10);
    assert.equal(LIFETIME_FINISH_MILESTONES[0], 1);
    assert.equal(VERIFIED_STREAK_MILESTONES[0], 3);
  });
});
