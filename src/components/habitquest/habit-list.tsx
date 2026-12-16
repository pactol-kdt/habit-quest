"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useIsClient } from "~/hooks/use-is-client";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "~/components/habitquest/confirm-dialog";
import { HabitMeasureControls } from "~/components/habitquest/habit-measure-controls";
import { HabitHistoryCalendar, HabitMasteryView, masteryRankColor } from "~/components/habitquest/habit-mastery-panel";
import { useDialogA11y } from "~/hooks/use-dialog-a11y";
import { DIFFICULTY_LABELS } from "~/lib/habitquest/constants";
import { describeRecurrence, formatNumber, getDifficultyExp, getTodayDateKey } from "~/lib/habitquest/utils";
import {
  describeHabitCue,
  describeStackFormula,
  isNextInStack,
} from "~/lib/habitquest/habit-loop";
import {
  finishCountsByHabit,
  formatTrackedAmount,
  masteryExpFromFinishCounts,
  masteryProgressFromExp,
  shouldOfferReflection,
  timerElapsedSeconds,
  trackingForDate,
  type HabitDayProgress,
  type HabitTimerSession,
  type HabitTrackingPeriod,
  type MasteryRankId,
  type TrackingKind,
} from "@habitquest/shared";
import { cn } from "~/lib/ui/cn";
import { useHabitQuestStore } from "~/store/habitquest-store";
import type { HabitPendingAction } from "~/store/habitquest-store";
import type { CompletionReflection, CompletionReflectionRecord, Habit, HabitCompletion } from "~/types/habitquest";

interface HabitListProps {
  habits: Habit[];
  allHabits?: Habit[];
  completedHabitIds: Set<string>;
  pendingHabitIds?: Set<string> | string[];
  pendingHabitActions?: Record<string, HabitPendingAction>;
  emptyMessage?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  showDueBadge?: boolean;
  dueHabitIds?: Set<string>;
  onComplete: (habitId: string) => void;
  onCompleteMinimum?: (habitId: string) => void;
  onReflect?: (habitId: string, reflection: CompletionReflectionRecord) => void;
  completions?: HabitCompletion[];
  dateKey?: string;
  onUncomplete?: (habitId: string) => void;
  /** Return a warning when undo would reclaim spent coins into a negative wallet. */
  evaluateUndo?: (habitId: string) => {
    clawback: number;
    coinsAfter: number;
  } | null;
  onEdit: (habit: Habit) => void;
  onDelete: (habitId: string) => void;
  onArchive?: (habitId: string) => void;
  onRestore?: (habitId: string) => void;
  onPause?: (habitId: string, pauseUntil: string | null) => void;
  onResume?: (habitId: string) => void;
  /** Compact rank and level on the Habits list. Today leaves this off. */
  showMastery?: boolean;
  /**
   * perform: Today, with finish controls.
   * manage: the roster, with schedule and an edit action. Finishing stays on Today.
   */
  presentation?: "perform" | "manage";
}

const TRACKING_LABEL: Record<string, string> = {
  simple: "Check",
  quantity: "Amount",
  counter: "Count",
  duration: "Time",
};

function trackingLabel(habit: Habit, date: string) {
  const periods = [...(habit.trackingPeriods ?? [])].sort((left, right) =>
    left.effectiveFrom.localeCompare(right.effectiveFrom),
  );
  let kind = "simple";
  for (const period of periods) {
    if (period.effectiveFrom <= date) {
      kind = period.kind;
    }
  }
  return TRACKING_LABEL[kind] ?? "Check";
}

function pendingHabitLabel(action: HabitPendingAction | undefined) {
  switch (action) {
    case "complete":
      return "Finishing…";
    case "uncomplete":
      return "Undoing…";
    case "delete":
      return "Deleting…";
    case "create":
      return "Creating…";
    case "update":
      return "Saving…";
    case "archive":
      return "Archiving…";
    case "restore":
      return "Restoring…";
    case "pause":
      return "Pausing…";
    case "resume":
      return "Resuming…";
    default:
      return "Working…";
  }
}

export function HabitList({
  habits,
  allHabits,
  completedHabitIds,
  pendingHabitIds,
  pendingHabitActions = {},
  emptyMessage = "No habits are due today.",
  emptyActionLabel,
  onEmptyAction,
  showDueBadge = false,
  dueHabitIds,
  onComplete,
  onCompleteMinimum,
  onReflect,
  completions = [],
  dateKey = "",
  onUncomplete,
  evaluateUndo,
  onEdit,
  onDelete,
  onArchive,
  onRestore,
  onPause,
  onResume,
  showMastery = false,
  presentation = "perform",
}: HabitListProps) {
  const managing = presentation === "manage";
  const catalog = allHabits ?? habits;
  const todayKey = dateKey || getTodayDateKey();
  const dayProgress = useHabitQuestStore((state) => state.dayProgress);
  const activeTimer = useHabitQuestStore((state) => state.activeTimer);
  const masteryBadges = useMemo(() => {
    const badges = new Map<string, { label: string; level: number; rankId: MasteryRankId }>();
    if (!showMastery) {
      return badges;
    }
    const counts = finishCountsByHabit(completions, todayKey);
    for (const habit of habits) {
      const count = counts.get(habit.id) ?? { full: 0, minimum: 0 };
      const progress = masteryProgressFromExp(masteryExpFromFinishCounts(count.full, count.minimum));
      badges.set(habit.id, {
        label: progress.rank.label,
        level: progress.level,
        rankId: progress.rank.id,
      });
    }
    return badges;
  }, [completions, habits, showMastery, todayKey]);
  const [menuHabit, setMenuHabit] = useState<Habit | null>(null);
  const [adjustHabitId, setAdjustHabitId] = useState<string | null>(null);
  const [actionMenu, setActionMenu] = useState<{
    habit: Habit;
    top: number;
    left: number;
  } | null>(null);
  const [deleteHabit, setDeleteHabit] = useState<Habit | null>(null);
  const [undoWarn, setUndoWarn] = useState<{
    habit: Habit;
    clawback: number;
    coinsAfter: number;
  } | null>(null);

  const reflectionHabitId = (() => {
    if (!onReflect || !dateKey) {
      return null;
    }
    const latest = completions
      .filter((entry) => entry.date === dateKey)
      .sort((left, right) => right.completedAt.localeCompare(left.completedAt))[0];
    if (!latest || latest.reflection) {
      return null;
    }
    const habit = catalog.find((entry) => entry.id === latest.habitId);
    if (!habit || !shouldOfferReflection(completions, habit, latest)) {
      return null;
    }
    return habit.id;
  })();

  function requestUncomplete(habit: Habit) {
    if (!onUncomplete) {
      return;
    }
    const warning = evaluateUndo?.(habit.id) ?? null;
    if (warning) {
      setUndoWarn({ habit, ...warning });
      return;
    }
    onUncomplete(habit.id);
  }

  if (!habits.length) {
    return (
      <div className="rounded-[0.9rem] border border-dashed border-white/10 bg-white/4 px-4 py-6 text-center">
        <p className="text-[13px] text-[var(--color-text-muted)]">{emptyMessage}</p>
        {onEmptyAction && emptyActionLabel ? (
          <button
            type="button"
            onClick={onEmptyAction}
            className="mt-3 rounded-[0.75rem] hq-btn-accent px-4 text-sm font-semibold"
          >
            {emptyActionLabel}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <div className="min-w-0 space-y-2.5">
        {habits.map((habit, index) => {
          const completed = completedHabitIds.has(habit.id);
          const dueToday = dueHabitIds?.has(habit.id) ?? true;
          const pendingSync = Array.isArray(pendingHabitIds)
            ? pendingHabitIds.includes(habit.id)
            : Boolean(pendingHabitIds?.has(habit.id));
          const pendingAction = pendingHabitActions[habit.id];
          const pendingLabel = pendingHabitLabel(pendingAction);
          const stackLine = describeStackFormula(habit, catalog);
          const cueLine = describeHabitCue(habit);
          const isNext = isNextInStack(habit, catalog, completedHabitIds);
          const notDue = showDueBadge && !dueToday;
          const subtitle = stackLine || cueLine;
          const todayCompletion = completions.find(
            (entry) => entry.habitId === habit.id && entry.date === dateKey,
          );
          const tiny = habit.tinyVersion.trim();
          const period = trackingForDate(habit, dateKey);
          const measured = Boolean(period);
          const mastery = showMastery ? masteryBadges.get(habit.id) : undefined;
          const kind = period?.kind ?? "simple";
          const measuredLine = period
            ? measuredProgressLine(habit.id, period, dayProgress, activeTimer, todayKey)
            : null;

          return (
            <motion.article
              key={`${habit.id}-${completed ? "done" : "open"}`}
              initial={completed ? { scale: 1.03, opacity: 0.85 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: completed ? 0 : index * 0.03, type: "spring", stiffness: 380, damping: 24 }}
              className={cn(
                "relative min-w-0 overflow-hidden rounded-[0.9rem] border p-3 transition sm:rounded-[1.15rem] sm:p-4",
                completed
                  ? "border-emerald-300/20 bg-emerald-300/6"
                  : isNext && !managing
                    ? "hq-card-next"
                    : "border-[var(--color-border)] bg-[var(--color-bg-muted)]",
                pendingSync && "opacity-80",
              )}
            >
              {isNext && !managing ? (
                <span
                  aria-hidden
                  className="hq-next-mark pointer-events-none absolute inset-y-3 left-0 w-1 rounded-full"
                />
              ) : null}

              <div className={cn("flex min-w-0 items-start gap-2.5", isNext && "pl-1.5")}>
                <span
                  aria-hidden
                  className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.7rem] bg-[color-mix(in_srgb,var(--color-cyan)_14%,transparent)] text-[var(--color-cyan)]"
                >
                  <HabitKindIcon kind={kind} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-start gap-2">
                    <h3 className="min-w-0 break-words text-[15px] font-semibold leading-5 text-white sm:text-base" title={habit.title}>
                      {habit.title}
                    </h3>
                    {isNext && !managing ? (
                      <span className="hq-chip-accent shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em]">
                        Next
                      </span>
                    ) : null}
                    {habit.archivedAt ? (
                      <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
                        Archived
                      </span>
                    ) : habit.pausedAt ? (
                      <span className="shrink-0 rounded-full bg-amber-300/15 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-amber-100">
                        Paused
                      </span>
                    ) : null}
                  </div>
                  {managing ? (
                    <p className="mt-0.5 text-[12px] leading-4 text-[var(--color-text-muted)]">{describeRecurrence(habit)}</p>
                  ) : completed && !measured ? (
                    <p className="mt-0.5 text-[12px] leading-4 text-[var(--color-text-muted)]">Completed</p>
                  ) : measuredLine && !managing ? (
                    <p className="mt-0.5 text-[12px] leading-4 text-[var(--color-text-muted)]">{measuredLine}</p>
                  ) : subtitle ? (
                    <p className="mt-0.5 truncate text-[12px] leading-4 text-[var(--color-text-muted)]">{subtitle}</p>
                  ) : null}
                  {showDueBadge || pendingSync || mastery || managing ? (
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                      {mastery ? (
                        <span
                          className="max-w-full truncate text-[11px] font-semibold"
                          style={{ color: masteryRankColor(mastery.rankId) }}
                          title={`${mastery.label}, level ${mastery.level}`}
                        >
                          {mastery.label} · Lv {mastery.level}
                        </span>
                      ) : null}
                      {showDueBadge ? (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em]",
                            dueToday
                              ? "bg-cyan-300/10 text-cyan-200"
                              : "bg-white/7 text-[var(--color-text-muted)]",
                          )}
                        >
                          {dueToday ? "Due today" : "Not due"}
                        </span>
                      ) : null}
                      {managing ? (
                        <span className="rounded-full border border-[var(--color-border)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
                          {trackingLabel(habit, todayKey)}
                        </span>
                      ) : null}
                      {managing && completed ? (
                        <span className="hq-status-done">Done today</span>
                      ) : null}
                      {pendingSync ? (
                        <span className="text-[12px] text-[var(--color-text-muted)]">{pendingLabel}</span>
                      ) : null}
                    </div>
                  ) : null}
                  {managing && subtitle ? (
                    <p className="mt-0.5 truncate text-[12px] leading-4 text-[var(--color-text-muted)]">{subtitle}</p>
                  ) : null}
                  {!managing && measured && subtitle ? (
                    <p className="mt-0.5 truncate text-[12px] leading-4 text-[var(--color-text-muted)]">{subtitle}</p>
                  ) : null}
                  {completed && todayCompletion?.minimum ? (
                    <p className="mt-0.5 text-[12px] text-[var(--color-text-muted)]">Counted as the minimum.</p>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {!managing && completed ? (
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--color-green)_18%,transparent)] text-[var(--color-green)]" aria-hidden>
                      <CheckIcon />
                    </span>
                  ) : null}
                  {managing ? (
                    <button
                      type="button"
                      onClick={() => onEdit(habit)}
                      disabled={pendingSync}
                      aria-label={`Edit ${habit.title}`}
                      className="hq-btn-secondary inline-flex min-h-11 items-center rounded-[0.7rem] px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Edit
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={(event) => {
                      if (!managing && measured) {
                        if (actionMenu?.habit.id === habit.id) {
                          setActionMenu(null);
                          return;
                        }
                        const rect = event.currentTarget.getBoundingClientRect();
                        const menuWidth = 168;
                        const left = Math.min(
                          Math.max(8, rect.right - menuWidth),
                          window.innerWidth - menuWidth - 8,
                        );
                        const top = rect.bottom + 6 + 104 > window.innerHeight
                          ? Math.max(8, rect.top - 110)
                          : rect.bottom + 6;
                        setActionMenu({ habit, top, left });
                        return;
                      }
                      setMenuHabit(habit);
                    }}
                    disabled={pendingSync}
                    aria-haspopup={!managing && measured ? "menu" : "dialog"}
                    aria-expanded={!managing && measured ? actionMenu?.habit.id === habit.id : undefined}
                    title={!managing && measured ? "More actions" : "Details"}
                    aria-label={
                      !managing && measured
                        ? `More actions for ${habit.title}`
                        : `View details for ${habit.title}`
                    }
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.7rem] text-[var(--color-text-muted)] transition hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <MoreIcon />
                  </button>
                </div>
              </div>
              {!managing && !measured && !completed ? (
                <div className="mt-2.5 flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <button
                    type="button"
                    onClick={() => onComplete(habit.id)}
                    disabled={pendingSync || notDue}
                    title={pendingSync ? pendingLabel : notDue ? "Not due" : "Done"}
                    aria-label={
                      pendingSync
                        ? pendingLabel
                        : notDue
                          ? `${habit.title} is not due`
                          : `Mark ${habit.title} done`
                    }
                    className={cn(
                      "flex min-h-11 w-full items-center justify-center rounded-[0.75rem] px-5 text-sm font-semibold sm:w-auto sm:min-w-[7.5rem]",
                      pendingSync || notDue
                        ? "cursor-not-allowed border border-white/10 bg-white/5 text-[var(--color-text-muted)]"
                        : "hq-btn-accent active:scale-[0.99]",
                    )}
                  >
                    {pendingSync ? pendingLabel : "Finish"}
                  </button>
                  {tiny && onCompleteMinimum ? (
                    <button
                      type="button"
                      onClick={() => onCompleteMinimum(habit.id)}
                      disabled={pendingSync || notDue}
                      className={cn(
                        "min-h-11 w-full min-w-0 rounded-[0.7rem] border border-white/10 px-3 py-2 text-left text-[13px] text-[var(--color-text-muted)] transition sm:w-auto sm:max-w-full",
                        pendingSync || notDue
                          ? "cursor-not-allowed opacity-60"
                          : "hover:border-white/20 hover:text-white",
                      )}
                    >
                      Do minimum: {tiny}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {!managing && completed && onUncomplete ? (
                <button
                  type="button"
                  onClick={() => requestUncomplete(habit)}
                  disabled={pendingSync}
                  aria-label={
                    measured
                      ? `Undo finish for ${habit.title}. The amount you logged stays.`
                      : `Undo finish for ${habit.title}`
                  }
                  className={cn(
                    "mt-2 min-h-11 rounded-[0.7rem] px-1 text-sm text-amber-100",
                    pendingSync ? "cursor-not-allowed opacity-60" : "hover:text-white",
                  )}
                >
                  {pendingSync ? pendingLabel : "Undo finish"}
                </button>
              ) : null}
              {measured && !managing ? (
                <HabitMeasureControls
                  habit={habit}
                  completed={completed}
                  editorOpen={adjustHabitId === habit.id}
                  onEditorOpenChange={(open) => setAdjustHabitId(open ? habit.id : null)}
                />
              ) : null}
              {!managing && completed && reflectionHabitId === habit.id && onReflect ? (
                <ReflectionPrompt
                  habit={habit}
                  onAnswer={(value) => onReflect(habit.id, value)}
                  onDismiss={() => onReflect(habit.id, "dismissed")}
                />
              ) : null}
            </motion.article>
          );
        })}
      </div>

      <HabitActionMenu
        menu={actionMenu}
        onClose={() => setActionMenu(null)}
        onDetails={() => {
          if (!actionMenu) {
            return;
          }
          setMenuHabit(actionMenu.habit);
          setActionMenu(null);
        }}
        onAdjust={() => {
          if (!actionMenu) {
            return;
          }
          setAdjustHabitId(actionMenu.habit.id);
          setActionMenu(null);
        }}
      />

      <HabitDetailDialog
        habit={menuHabit ? catalog.find((entry) => entry.id === menuHabit.id) ?? menuHabit : null}
        habits={catalog}
        completions={completions}
        today={todayKey}
        onClose={() => setMenuHabit(null)}
        onEdit={() => {
          if (!menuHabit) {
            return;
          }
          onEdit(menuHabit);
          setMenuHabit(null);
        }}
        onDelete={() => {
          setDeleteHabit(menuHabit);
          setMenuHabit(null);
        }}
        onArchive={
          onArchive
            ? (habitId) => {
                onArchive(habitId);
                setMenuHabit(null);
              }
            : undefined
        }
        onRestore={
          onRestore
            ? (habitId) => {
                onRestore(habitId);
                setMenuHabit(null);
              }
            : undefined
        }
        onPause={
          onPause
            ? (habitId, pauseUntil) => {
                onPause(habitId, pauseUntil);
                setMenuHabit(null);
              }
            : undefined
        }
        onResume={
          onResume
            ? (habitId) => {
                onResume(habitId);
                setMenuHabit(null);
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={Boolean(deleteHabit)}
        title={`Delete ${deleteHabit?.title ?? "this habit"}?`}
        description="This removes the habit and its history from your run. You cannot undo it."
        onClose={() => setDeleteHabit(null)}
      >
        <button
          type="button"
          onClick={() => setDeleteHabit(null)}
          className="min-h-12 rounded-full border border-white/10 px-5 py-3 text-sm text-[var(--color-text-muted)] hover:text-white"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            if (!deleteHabit) {
              return;
            }
            onDelete(deleteHabit.id);
            setDeleteHabit(null);
          }}
          className="min-h-12 rounded-full border border-rose-300/30 bg-rose-300/15 px-5 py-3 text-sm font-semibold text-rose-100 hover:bg-rose-300/25"
        >
          Delete habit
        </button>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(undoWarn)}
        title="Undo this finish?"
        description={
          undoWarn
            ? `Undoing "${undoWarn.habit.title}" takes back ${formatNumber(undoWarn.clawback)} coin${undoWarn.clawback === 1 ? "" : "s"} you already spent. Your balance becomes ${formatNumber(undoWarn.coinsAfter)}. That's allowed — it stays there until you earn more. You keep anything you bought.`
            : undefined
        }
        onClose={() => setUndoWarn(null)}
      >
        <button
          type="button"
          onClick={() => setUndoWarn(null)}
          className="min-h-12 rounded-full border border-white/10 px-5 py-3 text-sm text-[var(--color-text-muted)] hover:text-white"
        >
          Keep it done
        </button>
        <button
          type="button"
          onClick={() => {
            if (!undoWarn || !onUncomplete) {
              return;
            }
            onUncomplete(undoWarn.habit.id);
            setUndoWarn(null);
          }}
          className="min-h-12 rounded-full hq-btn-accent px-5 py-3 text-sm font-semibold text-slate-950"
        >
          Undo finish
        </button>
      </ConfirmDialog>
    </>
  );
}

function detailValue(value: string) {
  const trimmed = value.trim();
  return trimmed || "Not set";
}

function tomorrowDateKey() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function HabitDetailDialog({
  habit,
  habits,
  completions,
  today,
  onClose,
  onEdit,
  onDelete,
  onArchive,
  onRestore,
  onPause,
  onResume,
}: {
  habit: Habit | null;
  habits: Habit[];
  completions: HabitCompletion[];
  today: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onArchive?: (habitId: string) => void;
  onRestore?: (habitId: string) => void;
  onPause?: (habitId: string, pauseUntil: string | null) => void;
  onResume?: (habitId: string) => void;
}) {
  const mounted = useIsClient();
  const [pausingId, setPausingId] = useState<string | null>(null);
  const [section, setSection] = useState<"mastery" | "calendar" | "details">("mastery");
  const [sectionHabitId, setSectionHabitId] = useState(habit?.id ?? null);
  if ((habit?.id ?? null) !== sectionHabitId) {
    setSectionHabitId(habit?.id ?? null);
    setSection("mastery");
    setPausingId(null);
  }
  const pausing = habit !== null && pausingId === habit.id;
  const [resumeOn, setResumeOn] = useState(tomorrowDateKey);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(panelRef, onClose, mounted && habit !== null);

  if (!mounted) {
    return null;
  }

  const anchor = habit?.stackAfterHabitId
    ? habits.find((entry) => entry.id === habit.stackAfterHabitId)?.title
    : habit?.stackAfter;

  return createPortal(
    <AnimatePresence>
      {habit ? (
        <motion.div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-md sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="habit-detail-title"
            tabIndex={-1}
            className="glass-panel flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-[1.5rem] border border-white/10 outline-none sm:rounded-[0.9rem] sm:rounded-[1.15rem]"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-[0.22em] text-[var(--color-text-muted)]">Habit</p>
                <h2 id="habit-detail-title" className="section-title mt-2 break-words text-2xl text-white">
                  {habit.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                title="Close"
                aria-label="Close"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 text-[var(--color-text-muted)]"
              >
                <CloseIcon />
              </button>
            </div>
            <div role="tablist" aria-label="Habit sections" className="mt-4 grid grid-cols-3 gap-1 px-5">
              {(
                [
                  ["mastery", "Mastery"],
                  ["calendar", "Calendar"],
                  ["details", "Details"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`habit-tab-${id}`}
                  aria-selected={section === id}
                  aria-controls={`habit-panel-${id}`}
                  tabIndex={section === id ? 0 : -1}
                  onClick={() => setSection(id)}
                  onKeyDown={(event) => {
                    const order = ["mastery", "calendar", "details"] as const;
                    const index = order.indexOf(section);
                    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
                      return;
                    }
                    event.preventDefault();
                    const next = order[(index + (event.key === "ArrowRight" ? 1 : order.length - 1)) % order.length]!;
                    setSection(next);
                    event.currentTarget.parentElement
                      ?.querySelector<HTMLButtonElement>(`#habit-tab-${next}`)
                      ?.focus();
                  }}
                  className={cn(
                    "min-h-11 min-w-0 rounded-full px-3 text-sm",
                    section === id ? "bg-white/10 text-white" : "text-[var(--color-text-muted)]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div
              role="tabpanel"
              id={`habit-panel-${section}`}
              aria-labelledby={`habit-tab-${section}`}
              className="mt-4 grid min-h-0 flex-1 gap-4 overflow-y-auto px-5 pb-6"
            >
              {section === "mastery" ? (
                <HabitMasteryView habit={habit} completions={completions} today={today} />
              ) : null}
              {section === "calendar" ? (
                <HabitHistoryCalendar key={habit.id} habit={habit} completions={completions} today={today} />
              ) : null}
              {section === "details" ? (
              <>
              <DetailRow label="After I" value={detailValue(anchor ?? "")} />
              <DetailRow label="I will" value={habit.title} />
              <DetailRow label="Time" value={detailValue(habit.cueTime ?? "")} />
              <DetailRow label="Where" value={detailValue(habit.cueContext)} />
              <DetailRow label="I'm someone who" value={detailValue(habit.identityWhy)} />
              <DetailRow label="I want to feel" value={detailValue(habit.desiredFeeling)} />
              <DetailRow label="On a hard day" value={detailValue(habit.tinyVersion)} />
              <DetailRow label="Notes" value={detailValue(habit.description)} />
              <DetailRow
                label="Difficulty"
                value={`${DIFFICULTY_LABELS[habit.difficulty]} · ${getDifficultyExp(habit.difficulty)} EXP`}
              />
              <DetailRow label="How often" value={describeRecurrence(habit)} />
              {habit.archivedAt ? (
                <p className="text-sm leading-6 text-[var(--color-text-muted)]">
                  Archived. It stays off Today and stops reminders. Past finishes, mastery, coins, and level progress stay. Restoring continues this same habit.
                </p>
              ) : habit.pausedAt ? (
                <p className="text-sm leading-6 text-[var(--color-text-muted)]">
                  {habit.pauseUntil
                    ? `Paused until ${habit.pauseUntil}. It comes back that day. A paused day is not a finish and does not send a reminder.`
                    : "Paused until you resume. It is not due, and it does not send reminders."}
                </p>
              ) : null}
              {onArchive || onRestore || onPause || onResume ? (
                <div className="grid gap-2">
                  {habit.archivedAt && onRestore ? (
                    <button
                      type="button"
                      onClick={() => onRestore(habit.id)}
                      className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm text-white"
                    >
                      Restore habit
                    </button>
                  ) : null}
                  {!habit.archivedAt && habit.pausedAt && onResume ? (
                    <button
                      type="button"
                      onClick={() => onResume(habit.id)}
                      className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm text-white"
                    >
                      Resume now
                    </button>
                  ) : null}
                  {!habit.archivedAt && !habit.pausedAt && onPause ? (
                    pausing ? (
                      <div className="grid gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                        <label className="grid gap-1 text-sm text-[var(--color-text-muted)]" htmlFor="pause-until">
                          Resume on
                          <input
                            id="pause-until"
                            type="date"
                            min={tomorrowDateKey()}
                            value={resumeOn}
                            onChange={(event) => setResumeOn(event.target.value)}
                            className="min-h-11 rounded-xl border border-white/10 bg-slate-950 px-3 text-white"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => onPause(habit.id, resumeOn)}
                          className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm text-white"
                        >
                          Pause until that day
                        </button>
                        <button
                          type="button"
                          onClick={() => onPause(habit.id, null)}
                          className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm text-white"
                        >
                          Pause until I resume
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPausingId(habit.id)}
                        className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm text-white"
                      >
                        Pause habit
                      </button>
                    )
                  ) : null}
                  {!habit.archivedAt && onArchive ? (
                    <button
                      type="button"
                      onClick={() => onArchive(habit.id)}
                      className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm text-[var(--color-text-muted)]"
                    >
                      Archive habit
                    </button>
                  ) : null}
                </div>
              ) : null}
              </>
              ) : null}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={onEdit}
                title="Edit"
                aria-label={`Edit ${habit.title}`}
                className="flex h-11 w-11 items-center justify-center rounded-full hq-btn-accent text-slate-950"
              >
                <EditIcon />
              </button>
              <button
                type="button"
                onClick={onDelete}
                title="Delete"
                aria-label={`Delete ${habit.title}`}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-rose-300/25 text-rose-200"
              >
                <DeleteIcon />
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

function ReflectionPrompt({
  habit,
  onAnswer,
  onDismiss,
}: {
  habit: Habit;
  onAnswer: (value: CompletionReflection) => void;
  onDismiss: () => void;
}) {
  const feeling = habit.desiredFeeling.trim();
  const options: Array<{ value: CompletionReflection; label: string }> = feeling
    ? [
        { value: "better", label: "Yes" },
        { value: "fine", label: "A little" },
        { value: "hard", label: "No" },
      ]
    : [
        { value: "better", label: "Better than expected" },
        { value: "fine", label: "Fine" },
        { value: "hard", label: "Hard" },
      ];

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-black/20 px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-white">
          {feeling ? `You wanted to feel ${feeling}. Did you?` : "How did that feel?"}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 text-sm text-[var(--color-text-muted)] hover:text-white"
        >
          Not now
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="How it felt">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onAnswer(option.value)}
            className="min-h-11 rounded-full border border-white/10 px-3 py-2 text-sm text-[var(--color-text-muted)] transition hover:border-white/20 hover:text-white"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function HabitActionMenu({
  menu,
  onClose,
  onDetails,
  onAdjust,
}: {
  menu: { habit: Habit; top: number; left: number } | null;
  onClose: () => void;
  onDetails: () => void;
  onAdjust: () => void;
}) {
  const mounted = useIsClient();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) {
      return;
    }
    function handlePointerDown(event: MouseEvent) {
      const target = event.target;
      if (panelRef.current?.contains(target as Node)) {
        return;
      }
      if (target instanceof Element && target.closest("button[aria-haspopup='menu']")) {
        return;
      }
      onClose();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menu, onClose]);

  if (!mounted || !menu) {
    return null;
  }

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={`Actions for ${menu.habit.title}`}
      className="fixed z-[70] w-[10.5rem] rounded-[0.75rem] border border-[var(--color-border)] bg-[var(--color-bg-muted)] p-1 shadow-[0_16px_40px_rgba(0,0,0,0.35)]"
      style={{ top: menu.top, left: menu.left }}
    >
      <button
        type="button"
        role="menuitem"
        onClick={onDetails}
        className="flex min-h-11 w-full items-center rounded-[0.6rem] px-3 text-left text-sm text-white hover:bg-white/5"
      >
        Details
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onAdjust}
        className="flex min-h-11 w-full items-center rounded-[0.6rem] px-3 text-left text-sm text-white hover:bg-white/5"
      >
        Adjust
      </button>
    </div>,
    document.body,
  );
}

function measuredProgressLine(
  habitId: string,
  period: HabitTrackingPeriod,
  dayProgress: HabitDayProgress[] | undefined,
  activeTimer: HabitTimerSession | null | undefined,
  dateKey: string,
) {
  const stored = dayProgress?.find((entry) => entry.habitId === habitId && entry.date === dateKey)?.amount ?? 0;
  const shown =
    activeTimer?.habitId === habitId
      ? timerElapsedSeconds(activeTimer, new Date().toISOString()).seconds
      : stored;
  const current = formatTrackedAmount(period.kind, shown);
  const target = formatTrackedAmount(period.kind, period.fullTarget);
  const unit = period.kind === "duration" ? "" : period.unit;
  return `${current} / ${target}${unit ? ` ${unit}` : ""}`;
}

function HabitKindIcon({ kind }: { kind: TrackingKind | "simple" }) {
  if (kind === "counter") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M7 8h10M7 12h10M7 16h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "quantity") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M6 7h12v10H6z" stroke="currentColor" strokeWidth="1.8" />
        <path d="M9 12h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "duration") {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="7.2" stroke="currentColor" strokeWidth="1.8" />
        <path d="M12 8.5V12l2.4 1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 12.5 10 16.5 18 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="6.5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="17.5" cy="12" r="1.5" />
    </svg>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const missing = value === "Not set";
  return (
    <div className="min-w-0">
      <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-text-muted)]">{label}</p>
      <p className={cn("mt-1 break-words text-sm leading-6", missing ? "text-[var(--color-text-muted)]" : "text-white")}>
        {value}
      </p>
    </div>
  );
}

function CloseIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m7 7 10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m6 12 4 4 8-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 20h4l10-10-4-4L4 16v4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m12 6 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function DeleteIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 7h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M9 7V5h6v2M8 7l1 12h6l1-12" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

