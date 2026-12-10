import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSeedData } from "@habitquest/shared";
import { emptyCloudHandoff } from "./guest-handoff.ts";
import { mergeCloudSaveWithLocalDraft } from "./storage.ts";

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
});
