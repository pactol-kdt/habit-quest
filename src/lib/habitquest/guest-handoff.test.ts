import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSeedData } from "@habitquest/shared";
import { emptyCloudHandoff } from "./guest-handoff.ts";
import { hasExtractableLocalProgress, mergeCloudSaveWithLocalDraft, normalizeHabitQuestData } from "./storage.ts";

describe("guest account handoff", () => {
  it("installs a fresh save when signing in drops the guest run", () => {
    assert.equal(emptyCloudHandoff({ discardGuest: true }), "install-fresh");
  });

  it("keeps migrating a local cache for an already signed-in refresh", () => {
    assert.equal(emptyCloudHandoff({}), "migrate-local");
    assert.equal(emptyCloudHandoff({ discardGuest: false }), "migrate-local");
  });

  it("keeps pause, archive, and schedule history when a guest draft is newer", () => {
    const cloud = createSeedData();
    const local = createSeedData();
    const habitId = cloud.habits[0]?.id;
    assert.ok(habitId);
    local.habits = cloud.habits.map((habit) =>
      habit.id === habitId
        ? {
            ...habit,
            updatedAt: "2099-01-01T00:00:00.000Z",
            pausedAt: "2026-06-04T00:00:00.000Z",
            pauseUntil: "2026-06-10",
            pauseIntervals: [{ id: "pause_1", startedOn: "2026-06-04", endedOn: "2026-06-10" }],
            archiveIntervals: [{ id: "archive_1", startedOn: "2026-05-01", endedOn: "2026-05-20" }],
            schedulePeriods: [
              {
                id: "schedule_1",
                effectiveFrom: "2026-05-01",
                recurrence: "daily",
                customDays: [],
                certainty: "recorded",
              },
              {
                id: "schedule_2",
                effectiveFrom: "2026-06-01",
                recurrence: "weekly",
                customDays: [1],
                certainty: "recorded",
              },
            ],
          }
        : habit,
    );
    const merged = mergeCloudSaveWithLocalDraft(cloud, local, "2026-06-08");
    const habit = merged.data.habits.find((entry) => entry.id === habitId);
    assert.equal(merged.shouldPush, true);
    assert.equal(habit?.pauseUntil, "2026-06-10");
    assert.equal(habit?.pauseIntervals?.length, 1);
    assert.equal(habit?.archiveIntervals?.[0]?.endedOn, "2026-05-20");
    assert.equal(habit?.schedulePeriods?.length, 2);
    assert.equal(habit?.schedulePeriods?.[0]?.recurrence, "daily");
    assert.equal(habit?.schedulePeriods?.[1]?.recurrence, "weekly");
  });

  it("keeps the newer measured progress and one timer when a guest save joins an account", () => {
    const cloud = createSeedData();
    const local = createSeedData();
    const habitId = cloud.habits[0]!.id;
    cloud.dayProgress = [
      {
        id: "progress-cloud",
        habitId,
        date: "2026-12-11",
        amount: 2,
        trackingPeriodId: "period",
        revision: 1,
        operationIds: ["cloud-op"],
        updatedAt: "2026-12-11T01:00:00.000Z",
      },
    ];
    local.dayProgress = [
      {
        id: "progress-local",
        habitId,
        date: "2026-12-11",
        amount: 5,
        trackingPeriodId: "period",
        revision: 2,
        operationIds: ["local-op"],
        updatedAt: "2026-12-11T02:00:00.000Z",
      },
    ];
    local.activeTimer = {
      id: "timer-1",
      habitId,
      date: "2026-12-11",
      status: "paused",
      runningSince: null,
      accumulatedSeconds: 40,
      revision: 2,
    };
    cloud.activeTimer = {
      id: "timer-1",
      habitId,
      date: "2026-12-11",
      status: "paused",
      runningSince: null,
      accumulatedSeconds: 40,
      revision: 1,
    };
    local.habits = cloud.habits.map((habit) =>
      habit.id === habitId ? { ...habit, updatedAt: "2099-01-01T00:00:00.000Z" } : habit,
    );
    const merged = mergeCloudSaveWithLocalDraft(cloud, local, "2026-12-11");
    assert.equal(merged.shouldPush, true);
    assert.equal(merged.data.dayProgress?.find((entry) => entry.habitId === habitId)?.amount, 5);
    assert.equal(merged.data.activeTimer?.accumulatedSeconds, 40);
    assert.equal(merged.data.activeTimer?.revision, 2);

    const progressOnly = createSeedData();
    progressOnly.dayProgress = local.dayProgress;
    progressOnly.activeTimer = null;
    progressOnly.achievements = progressOnly.achievements.map((entry) => ({ ...entry, unlocked: false }));
    progressOnly.settings = { ...progressOnly.settings, displayName: "", onboardingCompleted: false };
    progressOnly.shopItems = progressOnly.shopItems.map((item) => ({ ...item, owned: false }));
    assert.equal(hasExtractableLocalProgress(progressOnly), true);
    const normalized = normalizeHabitQuestData({ ...createSeedData(), dayProgress: undefined, activeTimer: undefined });
    assert.deepEqual(normalized.dayProgress, []);
    assert.equal(normalized.activeTimer, null);
  });
});
