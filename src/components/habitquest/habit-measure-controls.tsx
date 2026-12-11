"use client";

import { useEffect, useState } from "react";
import {
  formatTrackedAmount,
  parseProgressEntry,
  progressEligibility,
  timerElapsedSeconds,
  trackingForDate,
} from "@habitquest/shared";
import { getTodayDateKey } from "~/lib/habitquest/utils";
import { useHabitQuestStore } from "~/store/habitquest-store";
import type { Habit } from "~/types/habitquest";

export function HabitMeasureControls({ habit, completed }: { habit: Habit; completed: boolean }) {
  const today = getTodayDateKey();
  const period = trackingForDate(habit, today);
  const dayProgress = useHabitQuestStore((state) => state.dayProgress);
  const completions = useHabitQuestStore((state) => state.completions);
  const activeTimer = useHabitQuestStore((state) => state.activeTimer);
  const adjustTodayProgress = useHabitQuestStore((state) => state.adjustTodayProgress);
  const upgradeTodayFinish = useHabitQuestStore((state) => state.upgradeTodayFinish);
  const runTimer = useHabitQuestStore((state) => state.runTimer);
  const completeHabitForToday = useHabitQuestStore((state) => state.completeHabitForToday);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"downgrade" | "remove" | null>(null);
  const [pending, setPending] = useState<{ op: "increment" | "decrement" | "set" | "reset"; amount?: number } | null>(null);
  const [now, setNow] = useState<string | null>(null);
  const runningHere = activeTimer?.habitId === habit.id && activeTimer.status === "running";

  useEffect(() => {
    if (!runningHere) {
      return;
    }
    const update = () => setNow(new Date().toISOString());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [runningHere]);

  if (!period) {
    return null;
  }
  const activePeriod = period;

  const stored = dayProgress?.find((entry) => entry.habitId === habit.id && entry.date === today)?.amount ?? 0;
  const liveAmount = activeTimer?.habitId === habit.id && now
    ? timerElapsedSeconds(activeTimer, now).seconds
    : stored;
  const shown = liveAmount;
  const eligibility = progressEligibility(stored, activePeriod);
  const finish = completions.find((entry) => entry.habitId === habit.id && entry.date === today);
  const currentText = formatTrackedAmount(activePeriod.kind, shown);
  const targetText = formatTrackedAmount(activePeriod.kind, activePeriod.fullTarget);
  const ratio = activePeriod.fullTarget > 0 ? Math.min(100, Math.round((shown / activePeriod.fullTarget) * 100)) : 0;

  function apply(op: "increment" | "decrement" | "set" | "reset", next?: number, accepted?: "downgrade" | "remove" | null) {
    const result = adjustTodayProgress(habit.id, {
      op,
      amount: next,
      confirm: accepted ?? null,
    });
    if (!result.ok && result.needsConfirm) {
      setConfirm(result.needsConfirm);
      setPending({ op, amount: next });
      setNotice(result.error);
      return;
    }
    setConfirm(null);
    setPending(null);
    setNotice(result.ok ? null : result.error);
  }

  function saveDraft() {
    const parsed = parseProgressEntry(activePeriod.kind, draft);
    if (!parsed.ok) {
      setNotice(parsed.error);
      return;
    }
    apply("set", parsed.value);
    setDraft("");
  }

  function start() {
    const result = runTimer(habit.id, { type: "start" });
    if (!result.ok && "needsReplace" in result && result.needsReplace) {
      setNotice("Another timer is open. Save it or cancel it before starting this one.");
      return;
    }
    setNotice(result.ok ? null : result.error);
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between gap-3 text-sm text-[var(--color-text-muted)]">
        <span>
          {currentText} / {targetText} {activePeriod.unit}
        </span>
        <span aria-hidden>{ratio}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
        <div className="h-full bg-cyan-200" style={{ width: `${ratio}%` }} />
      </div>
      <p className="sr-only">
        {currentText} of {targetText} {activePeriod.unit}. {eligibility.replace("-", " ")}.
      </p>
      {activePeriod.kind === "duration" ? (
        <div className="flex flex-wrap gap-2">
          {activeTimer?.habitId === habit.id && activeTimer.status === "running" ? (
            <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" aria-label={`Pause timer for ${habit.title}`} onClick={() => runTimer(habit.id, { type: "pause" })}>
              Pause
            </button>
          ) : (
            <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" aria-label={`${activeTimer?.habitId === habit.id ? "Resume" : "Start"} timer for ${habit.title}`} onClick={() => (activeTimer?.habitId === habit.id ? runTimer(habit.id, { type: "resume" }) : start())}>
              {activeTimer?.habitId === habit.id ? "Resume" : "Start"}
            </button>
          )}
          {activeTimer?.habitId === habit.id ? (
            <>
              <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" aria-label={`Save timer for ${habit.title}`} onClick={() => runTimer(habit.id, { type: "stop" })}>
                Save
              </button>
              <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" aria-label={`Cancel timer for ${habit.title}`} onClick={() => runTimer(habit.id, { type: "cancel" })}>
                Cancel
              </button>
            </>
          ) : null}
          {activeTimer && activeTimer.habitId !== habit.id ? (
            <>
              <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" onClick={() => runTimer(habit.id, { type: "start", replace: "save" })}>
                Save other timer
              </button>
              <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" onClick={() => runTimer(habit.id, { type: "start", replace: "cancel" })}>
                Cancel other timer
              </button>
            </>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="min-h-11 min-w-11 rounded-full border border-white/10 px-3 text-sm" aria-label={`Add ${formatTrackedAmount(activePeriod.kind, activePeriod.step)} ${activePeriod.unit} to ${habit.title}`} onClick={() => apply("increment")}>
            +
          </button>
          <button type="button" className="min-h-11 min-w-11 rounded-full border border-white/10 px-3 text-sm" aria-label={`Remove ${formatTrackedAmount(activePeriod.kind, activePeriod.step)} ${activePeriod.unit} from ${habit.title}`} onClick={() => apply("decrement")}>
            −
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`progress-${habit.id}`}>
          Set {habit.title} progress in {activePeriod.unit}
        </label>
        <input
          id={`progress-${habit.id}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          inputMode="decimal"
          className="min-h-11 w-28 rounded-full border border-white/10 bg-transparent px-3 text-sm"
          placeholder={activePeriod.kind === "duration" ? "Minutes" : "Amount"}
        />
        <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" onClick={saveDraft}>
          Set
        </button>
        <button type="button" className="min-h-11 rounded-full border border-white/10 px-3 text-sm" onClick={() => apply("reset")}>
          Reset
        </button>
      </div>
      {!completed && (eligibility === "minimum-eligible" || eligibility === "full-eligible") ? (
        <button
          type="button"
          className="min-h-11 rounded-full border border-cyan-300/40 px-3 text-sm text-cyan-100"
          onClick={() => completeHabitForToday(habit.id, { minimum: eligibility === "minimum-eligible" })}
        >
          {eligibility === "full-eligible" ? "Mark complete" : "Record minimum finish"}
        </button>
      ) : null}
      {finish?.minimum === true && eligibility === "full-eligible" ? (
          <button
            type="button"
            className="min-h-11 rounded-full border border-cyan-300/40 px-3 text-sm text-cyan-100"
            onClick={() => {
              const result = upgradeTodayFinish(habit.id);
              setNotice(result.ok ? null : result.error);
            }}
          >
            Upgrade to full finish
          </button>
      ) : null}
      {confirm ? (
        <div className="rounded-2xl border border-amber-300/30 p-3 text-sm">
          <p>{notice}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="min-h-11 rounded-full border border-white/10 px-3" onClick={() => apply(pending?.op ?? "set", pending?.amount, confirm)}>
              {confirm === "downgrade" ? "Downgrade to minimum" : "Remove the finish"}
            </button>
            <button type="button" className="min-h-11 rounded-full border border-white/10 px-3" onClick={() => { setConfirm(null); setNotice(null); }}>
              Keep it
            </button>
          </div>
        </div>
      ) : notice ? (
        <p className="text-sm text-amber-100" role="status">{notice}</p>
      ) : null}
    </div>
  );
}
