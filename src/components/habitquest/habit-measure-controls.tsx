"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  formatTrackedAmount,
  parseProgressEntry,
  progressEligibility,
  timerElapsedSeconds,
  trackingForDate,
} from "@habitquest/shared";
import { useDialogA11y } from "~/hooks/use-dialog-a11y";
import { useIsClient } from "~/hooks/use-is-client";
import { getTodayDateKey } from "~/lib/habitquest/utils";
import { useHabitQuestStore } from "~/store/habitquest-store";
import type { Habit } from "~/types/habitquest";

export function HabitMeasureControls({
  habit,
  completed,
  editorOpen,
  onEditorOpenChange,
}: {
  habit: Habit;
  completed: boolean;
  editorOpen: boolean;
  onEditorOpenChange: (open: boolean) => void;
}) {
  const today = getTodayDateKey();
  const period = trackingForDate(habit, today);
  const dayProgress = useHabitQuestStore((state) => state.dayProgress);
  const completions = useHabitQuestStore((state) => state.completions);
  const activeTimer = useHabitQuestStore((state) => state.activeTimer);
  const pending = useHabitQuestStore((state) => state.pendingHabitIds.includes(habit.id));
  const adjustTodayProgress = useHabitQuestStore((state) => state.adjustTodayProgress);
  const upgradeTodayFinish = useHabitQuestStore((state) => state.upgradeTodayFinish);
  const finishTodayTarget = useHabitQuestStore((state) => state.finishTodayTarget);
  const runTimer = useHabitQuestStore((state) => state.runTimer);
  const completeHabitForToday = useHabitQuestStore((state) => state.completeHabitForToday);
  const [draft, setDraft] = useState("");
  const [entryMode, setEntryMode] = useState<"add" | "set">("add");
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"downgrade" | "remove" | null>(null);
  const [pendingEdit, setPendingEdit] = useState<{ op: "increment" | "decrement" | "set" | "reset"; amount?: number } | null>(null);
  const [now, setNow] = useState<string | null>(null);
  const editorId = useId();
  const adjustTitleId = useId();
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
  const fullDone = Boolean(finish && !finish.minimum);
  const currentText = formatTrackedAmount(activePeriod.kind, shown);
  const targetText = formatTrackedAmount(activePeriod.kind, activePeriod.fullTarget);
  const stepText = formatTrackedAmount(activePeriod.kind, activePeriod.step);
  const ratio = activePeriod.fullTarget > 0 ? Math.min(100, Math.round((shown / activePeriod.fullTarget) * 100)) : 0;
  const unitLabel = activePeriod.kind === "duration" ? "" : activePeriod.unit;
  const canAttest = (activePeriod.kind === "counter" || activePeriod.kind === "quantity") && !fullDone;
  const filling = shown < activePeriod.fullTarget;
  const finishLabel = finish?.minimum && !filling
    ? "Upgrade to full finish"
    : filling
      ? `Finish ${targetText}${unitLabel ? ` ${unitLabel}` : ""}`
      : "Mark complete";

  function apply(op: "increment" | "decrement" | "set" | "reset", next?: number, accepted?: "downgrade" | "remove" | null) {
    const result = adjustTodayProgress(habit.id, {
      op,
      amount: next,
      confirm: accepted ?? null,
    });
    if (!result.ok && result.needsConfirm) {
      setConfirm(result.needsConfirm);
      setPendingEdit({ op, amount: next });
      setNotice(result.error);
      return false;
    }
    setConfirm(null);
    setPendingEdit(null);
    setNotice(result.ok ? null : result.error);
    if (result.ok) {
      setDraft("");
    }
    return result.ok;
  }

  function saveDraft() {
    const parsed = parseProgressEntry(activePeriod.kind, draft);
    if (!parsed.ok) {
      setNotice(parsed.error);
      return;
    }
    const saved = activePeriod.kind !== "duration" && entryMode === "add"
      ? apply("increment", parsed.value)
      : apply("set", parsed.value);
    if (saved) {
      onEditorOpenChange(false);
    }
  }

  function start() {
    const result = runTimer(habit.id, { type: "start" });
    if (!result.ok && "needsReplace" in result && result.needsReplace) {
      setNotice("Another timer is open. Save it or cancel it before starting this one.");
      return;
    }
    setNotice(result.ok ? null : result.error);
  }

  function finishTarget() {
    if (finish?.minimum && !filling) {
      const result = upgradeTodayFinish(habit.id);
      setNotice(result.ok ? null : result.error);
      return;
    }
    if (activePeriod.kind === "duration") {
      completeHabitForToday(habit.id, { minimum: false });
      return;
    }
    const result = finishTodayTarget(habit.id);
    setNotice(result.ok ? null : result.error);
  }

  const sessionHere = activeTimer?.habitId === habit.id;
  const otherTimer = Boolean(activeTimer && activeTimer.habitId !== habit.id);

  return (
    <div className="mt-2.5 grid min-w-0 gap-2">
      <button
        type="button"
        className="flex min-h-11 items-center justify-between gap-3 rounded-[0.7rem] text-left"
        onClick={() => {
          setEntryMode("set");
          onEditorOpenChange(true);
        }}
        aria-label={`Edit ${habit.title} total, currently ${currentText}${unitLabel ? ` ${unitLabel}` : ""}`}
      >
        <span className="sr-only">
          {currentText} / {targetText}{unitLabel ? ` ${unitLabel}` : ""}
        </span>
        {activePeriod.minimumTarget !== null && !finish ? (
          <span className="text-[12px] text-[var(--color-text-muted)]">
            minimum {formatTrackedAmount(activePeriod.kind, activePeriod.minimumTarget)}
            {unitLabel ? ` ${unitLabel}` : ""}
          </span>
        ) : (
          <span className="text-[12px] text-[var(--color-text-muted)]">Edit total</span>
        )}
        <span className="tabular-nums text-[12px] text-[var(--color-text-muted)]">{ratio}%</span>
      </button>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ratio}
        aria-valuetext={`${currentText} of ${targetText}${unitLabel ? ` ${unitLabel}` : ""}`}
      >
        <div className="hq-fill-accent h-full rounded-full" style={{ width: `${ratio}%` }} />
      </div>
      {completed && finish?.minimum ? (
        <p className="text-[12px] text-[var(--color-text-muted)]">Minimum recorded. More progress can upgrade it to a full finish.</p>
      ) : null}

      {activePeriod.kind === "duration" ? (
        <div className="flex flex-wrap gap-2">
          {runningHere ? (
            <button type="button" disabled={pending} className="hq-btn-quiet min-h-11 rounded-[0.7rem] px-3 text-sm" aria-label={`Pause timer for ${habit.title}`} onClick={() => runTimer(habit.id, { type: "pause" })}>
              Pause
            </button>
          ) : (
            <button type="button" disabled={pending} className="hq-btn-quiet min-h-11 rounded-[0.7rem] px-3 text-sm" aria-label={`${sessionHere ? "Resume" : "Start"} timer for ${habit.title}`} onClick={() => (sessionHere ? runTimer(habit.id, { type: "resume" }) : start())}>
              {sessionHere ? "Resume" : "Start timer"}
            </button>
          )}
          {sessionHere ? (
            <button type="button" disabled={pending} className="hq-btn-quiet min-h-11 rounded-[0.7rem] px-3 text-sm" aria-label={`Save timer for ${habit.title}`} onClick={() => runTimer(habit.id, { type: "stop" })}>
              Save
            </button>
          ) : null}
          {!finish && eligibility === "minimum-eligible" ? (
            <button type="button" disabled={pending} className="min-h-11 rounded-[0.7rem] border border-white/10 px-3 text-sm text-[var(--color-text-muted)]" onClick={() => completeHabitForToday(habit.id, { minimum: true })}>
              Record minimum
            </button>
          ) : null}
          {!fullDone && eligibility === "full-eligible" ? (
            <button type="button" disabled={pending} className="hq-btn-accent min-h-11 flex-1 rounded-[0.75rem] px-3 text-sm font-semibold" onClick={finishTarget}>
              {finish?.minimum ? "Upgrade to full finish" : "Mark complete"}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            disabled={pending}
            className="hq-btn-quiet min-h-11 shrink-0 rounded-[0.7rem] px-3 text-sm font-semibold"
            aria-label={`Add ${stepText} to ${habit.title}`}
            onClick={() => apply("increment")}
          >
            +{stepText}
          </button>
          {canAttest ? (
            <button
              type="button"
              disabled={pending}
              className="hq-btn-accent min-h-11 min-w-0 flex-1 rounded-[0.75rem] px-3 text-sm font-semibold"
              aria-label={filling
                ? `${finishLabel}. I did the full amount. Records the remaining ${formatTrackedAmount(activePeriod.kind, activePeriod.fullTarget - shown)}${unitLabel ? ` ${unitLabel}` : ""} and finishes ${habit.title}.`
                : `${finishLabel}. I did the full amount.`}
              onClick={finishTarget}
            >
              <span className="block leading-tight">
                <span className="block">{pending ? "Saving…" : filling ? "Finish" : finishLabel}</span>
                <span className="block text-[11px] font-normal opacity-80">I did the full amount</span>
              </span>
            </button>
          ) : null}
        </div>
      )}

      {!finish && eligibility === "minimum-eligible" && activePeriod.kind !== "duration" ? (
        <button
          type="button"
          disabled={pending}
          className="min-h-11 rounded-[0.7rem] border border-white/10 px-3 text-left text-[13px] text-[var(--color-text-muted)]"
          onClick={() => completeHabitForToday(habit.id, { minimum: true })}
        >
          Record minimum
        </button>
      ) : null}

      <AdjustDialog
        open={editorOpen}
        titleId={adjustTitleId}
        onClose={() => onEditorOpenChange(false)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Today</p>
            <h2 id={adjustTitleId} className="section-title mt-1 break-words text-xl text-white sm:text-2xl">
              Adjust {habit.title}
            </h2>
            <p className="mt-1 text-sm tabular-nums text-[var(--color-text-muted)]">
              {currentText} / {targetText}{unitLabel ? ` ${unitLabel}` : ""}
            </p>
          </div>
          <button
            type="button"
            className="hq-btn-quiet min-h-11 shrink-0 rounded-[0.7rem] px-3 text-sm"
            onClick={() => onEditorOpenChange(false)}
          >
            Hide adjust
          </button>
        </div>
        {activePeriod.kind === "duration" ? (
          <p className="text-sm leading-5 text-[var(--color-text-muted)]">Log minutes. This sets today’s saved total. It does not start the timer.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="How to apply this amount">
            <button type="button" aria-pressed={entryMode === "add"} className={chip(entryMode === "add")} onClick={() => setEntryMode("add")}>Add</button>
            <button type="button" aria-pressed={entryMode === "set"} className={chip(entryMode === "set")} onClick={() => setEntryMode("set")}>Set total</button>
          </div>
        )}
        <label className="grid gap-2" htmlFor={editorId}>
          <span className="text-sm text-[var(--color-text-muted)]">
            {activePeriod.kind === "duration"
              ? "Minutes to save"
              : entryMode === "add"
                ? `Amount to add${unitLabel ? `, ${unitLabel}` : ""}`
                : `Today's total${unitLabel ? `, ${unitLabel}` : ""}`}
          </span>
          <input
            id={editorId}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            inputMode={activePeriod.kind === "quantity" ? "decimal" : "numeric"}
            className="hq-field tabular-nums"
            placeholder={activePeriod.kind === "duration" ? "Minutes" : unitLabel || "Amount"}
          />
        </label>
        <button type="button" className="hq-btn-accent flex min-h-11 w-full items-center justify-center rounded-[0.75rem] px-5 text-sm font-semibold" onClick={saveDraft}>
          Apply
        </button>
        {activePeriod.kind !== "duration" ? (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="hq-btn-quiet min-h-11 rounded-[0.7rem] px-3 text-sm" aria-label={`Remove ${stepText} from ${habit.title}`} onClick={() => apply("decrement")}>
              −{stepText}
            </button>
            <button type="button" className="hq-btn-quiet min-h-11 rounded-[0.7rem] px-3 text-sm" onClick={() => apply("reset")}>
              Reset
            </button>
          </div>
        ) : sessionHere ? (
          <button type="button" className="hq-btn-quiet min-h-11 w-full rounded-[0.7rem] px-3 text-sm" aria-label={`Cancel timer for ${habit.title}`} onClick={() => runTimer(habit.id, { type: "cancel" })}>
            Cancel session
          </button>
        ) : null}
        {otherTimer ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className="hq-btn-quiet min-h-11 rounded-[0.7rem] px-3 text-sm" onClick={() => runTimer(habit.id, { type: "start", replace: "save" })}>
              Save the other timer
            </button>
            <button type="button" className="min-h-11 rounded-[0.7rem] border border-white/10 px-3 text-sm text-[var(--color-text-muted)]" onClick={() => runTimer(habit.id, { type: "start", replace: "cancel" })}>
              Cancel the other timer
            </button>
          </div>
        ) : null}
        {confirm ? (
          <div className="rounded-[0.9rem] border border-amber-300/30 p-3 text-sm" role="alert">
            <p>{notice}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button type="button" className="hq-btn-quiet min-h-11 rounded-[0.7rem] px-3 text-sm" onClick={() => {
                if (apply(pendingEdit?.op ?? "set", pendingEdit?.amount, confirm)) {
                  onEditorOpenChange(false);
                }
              }}>
                {confirm === "downgrade" ? "Downgrade to minimum" : "Remove the finish"}
              </button>
              <button type="button" className="min-h-11 rounded-[0.7rem] border border-white/10 px-3 text-sm text-[var(--color-text-muted)]" onClick={() => { setConfirm(null); setNotice(null); }}>
                Keep it
              </button>
            </div>
          </div>
        ) : notice ? (
          <p className="text-sm text-amber-100" role="alert">{notice}</p>
        ) : null}
      </AdjustDialog>

      {!editorOpen && confirm ? (
        <div className="rounded-2xl border border-amber-300/30 p-3 text-sm" role="alert">
          <p>{notice}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-full border border-white/10 px-3" onClick={() => apply(pendingEdit?.op ?? "set", pendingEdit?.amount, confirm)}>
              {confirm === "downgrade" ? "Downgrade to minimum" : "Remove the finish"}
            </button>
            <button type="button" className="min-h-11 rounded-full border border-white/10 px-3" onClick={() => { setConfirm(null); setNotice(null); }}>
              Keep it
            </button>
          </div>
        </div>
      ) : !editorOpen && notice ? (
        <p className="text-sm text-amber-100" role="alert">{notice}</p>
      ) : null}
    </div>
  );
}

function AdjustDialog({
  open,
  titleId,
  onClose,
  children,
}: {
  open: boolean;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const mounted = useIsClient();
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(panelRef, onClose, mounted && open);

  if (!mounted || !open) {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="glass-panel grid max-h-[min(92dvh,40rem)] w-full max-w-md gap-4 overflow-y-auto rounded-t-[1.25rem] border border-white/10 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 outline-none sm:rounded-[1.15rem] sm:px-5 sm:pb-5 sm:pt-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
        {children}
      </div>
    </div>,
    document.body,
  );
}

function chip(selected: boolean) {
  return selected
    ? "min-h-11 w-full rounded-[0.7rem] border border-[var(--color-cyan)] bg-[color-mix(in_srgb,var(--color-cyan)_18%,transparent)] px-3 text-sm font-semibold text-white"
    : "min-h-11 w-full rounded-[0.7rem] border border-white/10 px-3 text-sm text-[var(--color-text-muted)]";
}
