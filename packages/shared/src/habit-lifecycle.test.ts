import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyArchiveHabit,
  applyPauseHabit,
  applyRestoreHabit,
  applyResumeHabit,
} from "./habit-crud-mutations.ts";
import { settleHabitDayProgress } from "./day-settlement.ts";
import { applyCompleteHabitForToday } from "./habit-mutations.ts";
import {
  appendSchedulePeriod,
  individualHabitStreak,
  occurrenceOnDate,
  refreshHabitLifecycle,
} from "./habit-lifecycle.ts";
import { createSeedData } from "./seed.ts";
import { calculateChallengeProgress, checkDailyCompletion, getStreakStats, isHabitDueOnDate } from "./utils.ts";
import type { Habit, HabitCompletion, HabitQuestData } from "./types.ts";

function dailyHabit(overrides: Partial<Habit> = {}): Habit {
  const habit: Habit = {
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
    tinyVersion: "",
    createdAt: "2026-06-01T12:00:00.000Z",
    updatedAt: "2026-06-01T12:00:00.000Z",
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
  return habit;
}

function withHabit(habit: Habit): HabitQuestData {
  const data = createSeedData();
  return { ...data, habits: [habit], completions: [] };
}

function completion(date: string, minimum = false): HabitCompletion {
  return {
    id: `c_${date}`,
    habitId: "habit_daily",
    date,
    expEarned: minimum ? 5 : 10,
    streakBonusExp: 0,
    completedAt: `${date}T12:00:00.000Z`,
    minimum: minimum || undefined,
  };
}

describe("habit archive and pause", () => {
  it("hides an archived habit from Today and reminders without deleting completions", () => {
    const data = withHabit(dailyHabit());
    data.completions = [completion("2026-06-02")];
    const archived = applyArchiveHabit(data, "habit_daily", "2026-06-04");
    assert.equal(archived.ok, true);
    if (!archived.ok || !archived.habit) {
      return;
    }
    assert.equal(archived.data.completions.length, 1);
    assert.equal(isHabitDueOnDate(archived.habit, "2026-06-04"), false);
    assert.equal(isHabitDueOnDate(archived.habit, "2026-06-05"), false);
    assert.equal(occurrenceOnDate(archived.habit, "2026-06-02", completion("2026-06-02"), "2026-06-04"), "completed-full");
    const restored = applyRestoreHabit(archived.data, "habit_daily", "2026-06-06");
    assert.equal(restored.ok, true);
    if (!restored.ok || !restored.habit) {
      return;
    }
    assert.equal(isHabitDueOnDate(restored.habit, "2026-06-06"), true);
    assert.equal(restored.data.completions.length, 1);
  });

  it("pauses until a date, resumes automatically, and can resume early", () => {
    const data = withHabit(dailyHabit());
    const paused = applyPauseHabit(data, "habit_daily", "2026-06-05", "2026-06-02");
    assert.equal(paused.ok, true);
    if (!paused.ok || !paused.habit) {
      return;
    }
    assert.equal(isHabitDueOnDate(paused.habit, "2026-06-02"), false);
    assert.equal(isHabitDueOnDate(paused.habit, "2026-06-04"), false);
    assert.equal(occurrenceOnDate(paused.habit, "2026-06-03", null, "2026-06-04"), "paused");
    const refused = applyCompleteHabitForToday(paused.data, "habit_daily", "2026-06-03");
    assert.equal(refused.ok, false);

    const resumed = refreshHabitLifecycle(paused.habit, "2026-06-05");
    assert.equal(resumed.pausedAt, null);
    assert.equal(isHabitDueOnDate(resumed, "2026-06-05"), true);

    const early = applyResumeHabit(paused.data, "habit_daily", "2026-06-03");
    assert.equal(early.ok, true);
    if (!early.ok || !early.habit) {
      return;
    }
    assert.equal(isHabitDueOnDate(early.habit, "2026-06-03"), true);
    assert.equal(occurrenceOnDate(early.habit, "2026-06-02", null, "2026-06-03"), "paused");
  });

  it("closes a pause that starts and resumes on the same day", () => {
    const data = withHabit(dailyHabit());
    const paused = applyPauseHabit(data, "habit_daily", null, "2026-06-02");
    assert.equal(paused.ok, true);
    if (!paused.ok) {
      return;
    }
    const resumed = applyResumeHabit(paused.data, "habit_daily", "2026-06-02");
    assert.equal(resumed.ok, true);
    if (!resumed.ok || !resumed.habit) {
      return;
    }
    assert.equal(resumed.habit.pausedAt, null);
    assert.equal(resumed.habit.pauseIntervals[0]?.endedOn, "2026-06-02");
    assert.equal(isHabitDueOnDate(resumed.habit, "2026-06-02"), true);
  });

  it("keeps the global streak rules and skips paused days on the habit streak", () => {
    const habit = dailyHabit({
      pauseIntervals: [{ id: "p1", startedOn: "2026-06-02", endedOn: "2026-06-03" }],
      pausedAt: null,
    });
    const completions = [completion("2026-06-01"), completion("2026-06-03", true)];
    assert.equal(getStreakStats(completions, "2026-06-03").currentStreak, 1);
    assert.deepEqual(individualHabitStreak(habit, completions, "2026-06-03"), {
      current: 2,
      best: 2,
    });
  });

  it("does not claw a weekly challenge back when the habit is paused afterward", () => {
    const data = withHabit(dailyHabit());
    data.completions = [completion("2026-06-02")];
    const paused = applyPauseHabit(data, "habit_daily", null, "2026-06-03");
    assert.equal(paused.ok, true);
    if (!paused.ok) {
      return;
    }
    const weekly = paused.data.challenges.find((entry) => entry.period === "weekly");
    assert.ok(weekly);
    const progressed = calculateChallengeProgress(
      { ...weekly, startsAt: "2026-06-01", endsAt: "2026-06-07" },
      paused.data,
      new Date(2026, 5, 3),
    );
    assert.equal(progressed.progress, 1);
  });
});

describe("historical schedules", () => {
  it("does not treat dates before the first recorded period as missed", () => {
    const habit = dailyHabit({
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
    assert.equal(occurrenceOnDate(habit, "2026-06-02", null, "2026-06-06"), "unknown");
    assert.equal(
      occurrenceOnDate(habit, "2026-06-02", completion("2026-06-02"), "2026-06-06"),
      "completed-full",
    );
    assert.equal(occurrenceOnDate(habit, "2026-06-05", null, "2026-06-06"), "missed");
  });

  it("keeps the old recurrence for dates before a schedule change", () => {
    const habit = dailyHabit();
    const changed: Habit = {
      ...habit,
      recurrence: "weekly",
      customDays: [1],
      schedulePeriods: appendSchedulePeriod(habit, "weekly", [1], "2026-06-08"),
    };
    assert.equal(isHabitDueOnDate(changed, "2026-06-02"), true);
    assert.equal(isHabitDueOnDate(changed, "2026-06-08"), true);
    assert.equal(isHabitDueOnDate(changed, "2026-06-09"), false);
  });

  it("keeps earlier days when the same day is edited twice", () => {
    const habit = dailyHabit();
    const first: Habit = {
      ...habit,
      recurrence: "weekly",
      customDays: [1],
      schedulePeriods: appendSchedulePeriod(habit, "weekly", [1], "2026-06-08"),
    };
    const second: Habit = {
      ...first,
      customDays: [3],
      schedulePeriods: appendSchedulePeriod(first, "weekly", [3], "2026-06-08"),
    };
    assert.equal(second.schedulePeriods?.filter((period) => period.effectiveFrom === "2026-06-01").length, 1);
    assert.equal(second.schedulePeriods?.filter((period) => period.effectiveFrom === "2026-06-08").length, 1);
    assert.equal(isHabitDueOnDate(second, "2026-06-02"), true);
    assert.equal(isHabitDueOnDate(second, "2026-06-08"), false);
    assert.equal(isHabitDueOnDate(second, "2026-06-10"), true);
  });
});

describe("same-day archive and pause settlement", () => {
  it("keeps a finish that was recorded before the habit was archived that day", () => {
    const data = withHabit(dailyHabit());
    const completed = applyCompleteHabitForToday(data, "habit_daily", "2026-06-04");
    assert.equal(completed.ok, true);
    if (!completed.ok) {
      return;
    }
    const archived = applyArchiveHabit(completed.data, "habit_daily", "2026-06-04");
    assert.equal(archived.ok, true);
    if (!archived.ok || !archived.habit) {
      return;
    }
    assert.equal(isHabitDueOnDate(archived.habit, "2026-06-04"), false);
    assert.equal(archived.data.completions.length, 1);
    const settled = settleHabitDayProgress(
      {
        ...archived.data,
        rewardSystems: {
          ...archived.data.rewardSystems,
          progressSettledThroughDate: "2026-06-03",
        },
      },
      "2026-06-04",
    );
    assert.equal(settled.data.completions.length, 1);
    assert.ok(settled.data.userProgress.totalExp >= completed.data.userProgress.totalExp);
  });

  it("does not treat a same-day pause as a missed finish or a new reward", () => {
    const data = withHabit(dailyHabit());
    const paused = applyPauseHabit(data, "habit_daily", null, "2026-06-04");
    assert.equal(paused.ok, true);
    if (!paused.ok || !paused.habit) {
      return;
    }
    assert.equal(occurrenceOnDate(paused.habit, "2026-06-04", null, "2026-06-04"), "paused");
    const before = paused.data.wallet.totalCoins;
    const settled = settleHabitDayProgress(
      {
        ...paused.data,
        rewardSystems: {
          ...paused.data.rewardSystems,
          progressSettledThroughDate: "2026-06-03",
        },
      },
      "2026-06-04",
    );
    assert.equal(settled.data.completions.length, 0);
    assert.equal(settled.data.wallet.totalCoins, before);
    assert.equal(checkDailyCompletion(settled.data, "2026-06-04").qualifiesForReward, false);
  });
});
