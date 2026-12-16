"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  buildHabitCalendarMonth,
  dateKeyWeekday,
  formatTrackedAmount,
  trackingForDate,
  habitMasterySnapshot,
  isDateKey,
  masteryMilestones,
  shiftDateKey,
  type ConsistencyWindow,
  type HabitDayFacts,
  type HabitDaySummary,
  type MasteryRankId,
} from "@habitquest/shared";
import { formatNumber } from "~/lib/habitquest/utils";
import { useHabitQuestStore } from "~/store/habitquest-store";
import { cn } from "~/lib/ui/cn";
import type { Habit, HabitCompletion } from "~/types/habitquest";

const RANK_COLOR: Record<MasteryRankId, string> = {
  novice: "var(--color-text-muted)",
  apprentice: "var(--color-cyan)",
  adept: "var(--color-green)",
  expert: "var(--color-gold)",
  master: "var(--color-pink)",
  grandmaster: "var(--color-gold)",
  legend: "var(--color-gold)",
};

const MARK: Record<HabitDaySummary, string> = {
  full: "Full",
  minimum: "Min",
  "full-unverified": "Full?",
  "minimum-unverified": "Min?",
  missed: "Miss",
  unscheduled: "Off",
  paused: "Pause",
  archived: "Arc",
  unknown: "?",
  "today-pending": "Due",
  future: "Later",
  "before-habit": "—",
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const WINDOWS: Array<{ id: ConsistencyWindow; label: string }> = [
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All" },
];

export function masteryRankColor(rankId: MasteryRankId) {
  return RANK_COLOR[rankId];
}

function explainDay(facts: HabitDayFacts) {
  if (facts.summary === "future") {
    return facts.context === "archived"
      ? "Upcoming day. This habit is archived, so it is not scheduled."
      : "Upcoming day. Future days are not misses.";
  }
  if (facts.summary === "before-habit") {
    return "Before this habit existed.";
  }
  if (facts.summary === "today-pending") {
    return "Due today. The day is still open, so it does not break the streak yet.";
  }
  if (facts.summary === "missed") {
    return "Missed a scheduled day. It lowers consistency and breaks the habit streak.";
  }
  if (facts.summary === "paused") {
    return "Paused. This day is skipped. It does not break the streak or change consistency.";
  }
  if (facts.summary === "archived") {
    return "Archived. This day is skipped. It does not break the streak or change consistency.";
  }
  if (facts.summary === "unknown") {
    return "No recorded schedule for this day. It is not a miss, and it does not extend the verified streak.";
  }
  if (facts.summary === "unscheduled") {
    return "Not a scheduled day. It is skipped.";
  }
  const name = facts.finish === "minimum" ? "Minimum finish" : "Full finish";
  if (facts.summary === "full" || facts.summary === "minimum") {
    return `${name}. It counts toward mastery, consistency, and the habit streak.`;
  }
  if (facts.context === "unknown") {
    return `${name} recorded. The schedule for this day is unknown, so it counts toward mastery only.`;
  }
  if (facts.context === "paused" || facts.context === "archived") {
    const state = facts.context === "paused" ? "paused" : "archived";
    if (facts.streak === "count") {
      return `${name} recorded on a ${state} day. Mastery and the habit streak keep it. Consistency leaves the day out.`;
    }
    return `${name} recorded on a ${state} day. Mastery keeps it. Consistency and the verified streak leave it out.`;
  }
  if (facts.context === "unscheduled" || facts.context === "before-habit") {
    return `${name} recorded outside the verified schedule. It counts toward mastery only.`;
  }
  return `${name} recorded. It counts toward mastery.`;
}

function longDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year!, (month ?? 1) - 1, day ?? 1).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatPercent(value: number) {
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function HabitMasteryView({
  habit,
  completions,
  today,
}: {
  habit: Habit;
  completions: HabitCompletion[];
  today: string;
}) {
  const [window, setWindow] = useState<ConsistencyWindow>("30");
  const snapshot = useMemo(
    () => habitMasterySnapshot(habit, completions, today, window),
    [completions, habit, today, window],
  );
  const milestones = useMemo(
    () =>
      masteryMilestones({
        lifetimeFinishes: snapshot.lifetimeFinishes,
        bestStreak: snapshot.bestStreak,
        level: snapshot.progress.level,
      }),
    [snapshot.bestStreak, snapshot.lifetimeFinishes, snapshot.progress.level],
  );
  const progress = snapshot.progress;
  const consistency = snapshot.consistency;

  if (!isDateKey(today)) {
    return <p className="text-sm text-[var(--color-text-muted)]">Mastery is unavailable right now.</p>;
  }

  const status = habit.archivedAt
    ? "Archived. Mastery, finishes, and history stay with this habit."
    : habit.pausedAt
      ? habit.pauseUntil
        ? `Paused until ${habit.pauseUntil}. Mastery stays.`
        : "Paused until you resume. Mastery stays."
      : "Active.";

  return (
    <div className="grid gap-4">
      <p className="text-sm leading-6 text-[var(--color-text-muted)]">{status}</p>
      <div
        className="rounded-[1.15rem] border px-4 py-3"
        style={{ borderColor: RANK_COLOR[progress.rank.id] }}
      >
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Mastery rank</p>
        <p className="mt-1 text-xl font-semibold" style={{ color: RANK_COLOR[progress.rank.id] }}>
          {progress.rank.label}
        </p>
        <p className="mt-1 text-sm text-white">Level {progress.level}</p>
        <p className="mt-1 text-sm leading-6 text-[var(--color-text-muted)]">
          {progress.remainingExp === 0 && progress.expForNextLevel === progress.expIntoLevel
            ? `Lifetime ${formatNumber(progress.masteryExp)} MXP. Level ${formatNumber(progress.level)} is as far as this screen calculates.`
            : `Lifetime ${formatNumber(progress.masteryExp)} MXP. ${formatNumber(progress.expIntoLevel)} / ${formatNumber(progress.expForNextLevel)} MXP toward level ${formatNumber(progress.level + 1)}.`}
        </p>
        <p className="text-sm leading-6 text-[var(--color-text-muted)]">
          {progress.nextRank
            ? `${formatNumber(progress.expToNextRank ?? 0)} MXP to ${progress.nextRank.label}, level ${progress.nextRank.minLevel}.`
            : "Legend is the highest rank. This bar tracks the next level, not another rank."}
        </p>
        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-white/6 ring-1 ring-white/8"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.progressPercent)}
          aria-label={
            progress.nextRank
              ? `${progress.rank.label}, level ${progress.level}, ${progress.progressPercent}% to the next level, ${progress.expToNextRank} mastery EXP to ${progress.nextRank.label}`
              : `${progress.rank.label}, level ${progress.level}, ${progress.progressPercent}% to the next level. Legend is the highest rank.`
          }
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${progress.progressPercent}%`,
              background: RANK_COLOR[progress.rank.id],
            }}
          />
        </div>
        {snapshot.lifetimeFinishes === 0 ? (
          <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
            No finishes yet. A full finish adds 10 mastery EXP. A minimum finish adds 5.
          </p>
        ) : null}
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Habit streak</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Stat label="Current streak" value={String(snapshot.currentStreak)} />
          <Stat label="Best streak" value={String(snapshot.bestStreak)} />
        </div>
        <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
          The habit streak counts scheduled days in a row. Paused, archived, and off days are skipped. A missed day breaks it. Days before the schedule was recorded do not extend it. The streak on Today is separate, and a streak freeze protects only that one.
        </p>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Consistency</p>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Consistency range">
            {WINDOWS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                aria-pressed={window === entry.id}
                onClick={() => setWindow(entry.id)}
                className={cn(
                  "min-h-11 rounded-full px-3 text-sm",
                  window === entry.id ? "bg-white/10 text-white" : "text-[var(--color-text-muted)]",
                )}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-2xl font-semibold text-white">
          {consistency.percent === null ? "Not enough history" : formatPercent(consistency.percent)}
        </p>
        <p className="mt-1 text-sm leading-6 text-[var(--color-text-muted)]">
          {consistency.percent === null
            ? "No verified scheduled days in this range yet. Lifetime finishes can still count toward mastery."
            : `${formatNumber(consistency.completedEligible)} of ${formatNumber(consistency.knownEligible)} scheduled days finished.`}{" "}
          {consistency.todayStatus === "included"
            ? "Today's finish is included."
            : consistency.todayStatus === "open"
              ? "Today is still open, so it is not in this percentage yet."
              : "Today is outside the scheduled days in this range."}{" "}
          This range includes today.
        </p>
        <details className="mt-2 text-sm text-[var(--color-text-muted)]">
          <summary className="min-h-11 cursor-pointer py-2 text-white">How this range is counted</summary>
          <ul className="grid gap-1 pb-2 leading-6">
            <li>Scheduled finishes: {formatNumber(consistency.completedEligible)}</li>
            <li>Missed scheduled days: {formatNumber(consistency.missed)}</li>
            <li>Paused days: {formatNumber(consistency.paused)}</li>
            <li>Archived days: {formatNumber(consistency.archived)}</li>
            <li>Not scheduled: {formatNumber(consistency.unscheduled)}</li>
            <li>Unknown schedule: {formatNumber(consistency.unknown)}</li>
          </ul>
          <p className="pb-2 leading-6">
            Mastery level is accumulated practice. Consistency is how closely this habit followed the schedule you chose. A weekly habit is not behind just because it has fewer days. Consistency is scheduled finishes divided by finishes plus misses. Lifetime finishes are {formatNumber(snapshot.lifetimeFinishes)}, including days with no saved schedule. Those days stay out of the percentage.
            {consistency.historyTruncated ? " Older days in this range were not included." : ""}
          </p>
        </details>
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Practice record</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Stat label="Full finishes" value={formatNumber(snapshot.fullFinishCount)} />
          <Stat label="Minimum finishes" value={formatNumber(snapshot.minimumFinishCount)} />
        </div>
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Milestones</p>
        <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
          These follow your finishes. Undoing a finish can move one back. They do not pay coins or level progress.
        </p>
        <ul className="mt-2 grid gap-2">
          {[milestones.nextFinish, milestones.nextStreak, milestones.nextRank].filter(Boolean).map((entry) => (
            <li key={entry!.id} className="rounded-2xl border border-white/10 px-3 py-2 text-sm text-white">
              Next: {entry!.label}
              <span className="mt-1 block text-[var(--color-text-muted)]">
                {formatNumber(Math.min(entry!.current, entry!.target))} / {formatNumber(entry!.target)}
              </span>
            </li>
          ))}
        </ul>
        {milestones.achieved.length ? (
          <details className="mt-2 text-sm">
            <summary className="min-h-11 cursor-pointer py-2 text-white">
              Reached ({milestones.achieved.length})
            </summary>
            <ul className="grid gap-1 pb-2 text-[var(--color-text-muted)]">
              {milestones.achieved.map((entry) => (
                <li key={entry.id}>Reached: {entry.label}</li>
              ))}
            </ul>
          </details>
        ) : (
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">No milestones reached yet.</p>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/10 px-3 py-2">
      <p className="truncate text-xs uppercase tracking-[0.14em] text-[var(--color-text-muted)]">{label}</p>
      <p className="mt-1 text-lg font-semibold text-white">{value}</p>
    </div>
  );
}

export function HabitHistoryCalendar({
  habit,
  completions,
  today,
}: {
  habit: Habit;
  completions: HabitCompletion[];
  today: string;
}) {
  const initialYear = Number(today.slice(0, 4));
  const initialMonth = Number(today.slice(5, 7));
  const [year, setYear] = useState(Number.isInteger(initialYear) ? initialYear : 2026);
  const [month, setMonth] = useState(initialMonth >= 1 && initialMonth <= 12 ? initialMonth : 1);
  const [cursor, setCursor] = useState(isDateKey(today) ? today : `${year}-${pad(month)}-01`);
  const keyboardNav = useRef(false);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const dayProgress = useHabitQuestStore((state) => state.dayProgress);

  const calendar = useMemo(
    () => buildHabitCalendarMonth(habit, completions, today, year, month),
    [completions, habit, month, today, year],
  );

  useEffect(() => {
    if (!keyboardNav.current) {
      return;
    }
    keyboardNav.current = false;
    buttons.current.get(cursor)?.focus();
  }, [cursor, month, year]);

  if (!isDateKey(today) || !calendar) {
    return <p className="text-sm text-[var(--color-text-muted)]">This calendar is unavailable right now.</p>;
  }

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  const selected = calendar.weeks.flat().find((cell) => cell.date === cursor) ?? null;
  const recorded = selected
    ? dayProgress?.find((entry) => entry.habitId === habit.id && entry.date === selected.date) ?? null
    : null;
  const historical = selected ? trackingForDate(habit, selected.date) : null;
  const measureLine = recorded && historical
    ? `${formatTrackedAmount(historical.kind, recorded.amount)} / ${formatTrackedAmount(historical.kind, historical.fullTarget)} ${historical.unit}`
    : recorded
      ? "Recorded activity uses an unknown tracking setup."
      : null;
  const inMonth = calendar.weeks.flat().filter((cell) => cell.inMonth);
  const quietMonth = inMonth.every(
    (cell) => cell.facts.summary === "future" || cell.facts.summary === "before-habit" || cell.facts.summary === "unknown",
  );

  function showDate(date: string, fromKeyboard: boolean) {
    if (!isDateKey(date)) {
      return;
    }
    keyboardNav.current = fromKeyboard;
    setCursor(date);
    setYear(Number(date.slice(0, 4)));
    setMonth(Number(date.slice(5, 7)));
  }

  function shiftMonth(delta: number) {
    const next = new Date(year, month - 1 + delta, 1);
    const nextYear = next.getFullYear();
    const nextMonth = next.getMonth() + 1;
    const length = new Date(nextYear, nextMonth, 0).getDate();
    const day = Math.min(Number(cursor.slice(8, 10)) || 1, length);
    showDate(`${nextYear}-${pad(nextMonth)}-${pad(day)}`, false);
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: 7,
      ArrowUp: -7,
    };
    if (event.key === "PageDown" || event.key === "PageUp") {
      event.preventDefault();
      const next = new Date(year, month - 1 + (event.key === "PageDown" ? 1 : -1), 1);
      const nextYear = next.getFullYear();
      const nextMonth = next.getMonth() + 1;
      const length = new Date(nextYear, nextMonth, 0).getDate();
      const day = Math.min(Number(cursor.slice(8, 10)) || 1, length);
      showDate(`${nextYear}-${pad(nextMonth)}-${pad(day)}`, true);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      showDate(shiftDateKey(cursor, -dateKeyWeekday(cursor)), true);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      showDate(shiftDateKey(cursor, 6 - dateKeyWeekday(cursor)), true);
      return;
    }
    const step = steps[event.key];
    if (!step) {
      return;
    }
    event.preventDefault();
    showDate(shiftDateKey(cursor, step), true);
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-white">{monthLabel}</h3>
        <div className="flex flex-wrap gap-1">
          <button type="button" onClick={() => shiftMonth(-1)} className="min-h-11 rounded-full border border-white/10 px-3 text-sm text-white">
            Previous
          </button>
          <button
            type="button"
            onClick={() => showDate(today, false)}
            className="min-h-11 rounded-full border border-white/10 px-3 text-sm text-white"
          >
            This month
          </button>
          <button type="button" onClick={() => shiftMonth(1)} className="min-h-11 rounded-full border border-white/10 px-3 text-sm text-white">
            Next
          </button>
        </div>
      </div>
      <p id="habit-calendar-help" className="text-sm leading-6 text-[var(--color-text-muted)]">
        Arrow keys move between days. The words in each day match the legend.
      </p>
      {quietMonth ? (
        <p className="text-sm leading-6 text-[var(--color-text-muted)]">
          No verified schedule in this month. A finish can still show when one was recorded.
        </p>
      ) : null}
      <div
        role="grid"
        aria-label={`${habit.title} activity`}
        aria-describedby="habit-calendar-help"
        onKeyDown={onGridKeyDown}
        className="grid min-w-0 grid-cols-7 gap-1"
      >
        {WEEKDAYS.map((day) => (
          <div key={day} role="columnheader" className="truncate text-center text-[10px] uppercase text-[var(--color-text-muted)]">
            {day}
          </div>
        ))}
        {calendar.weeks.flat().map((cell) => {
          const selectedDay = cell.date === cursor;
          const label = `${longDate(cell.date)}. ${MARK[cell.facts.summary]}. ${explainDay(cell.facts)}`;
          return (
            <button
              key={cell.date}
              ref={(node) => {
                if (node) {
                  buttons.current.set(cell.date, node);
                } else {
                  buttons.current.delete(cell.date);
                }
              }}
              type="button"
              role="gridcell"
              tabIndex={selectedDay ? 0 : -1}
              aria-selected={selectedDay}
              aria-current={cell.date === today ? "date" : undefined}
              aria-label={label}
              onClick={() => showDate(cell.date, false)}
              className={cn(
                "flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg border px-0.5 text-[10px] leading-tight",
                cell.inMonth ? "border-white/10 text-white" : "border-transparent text-[var(--color-text-muted)] opacity-60",
                selectedDay && "ring-2 ring-white",
                cell.date === today && "border-[var(--color-cyan)]",
              )}
            >
              <span>{Number(cell.date.slice(8, 10))}</span>
              <span className="max-w-full truncate">{MARK[cell.facts.summary]}</span>
            </button>
          );
        })}
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs leading-5 text-[var(--color-text-muted)]" aria-label="Calendar legend">
        <li>Full — full finish</li>
        <li>Min — minimum finish</li>
        <li>Full? — finish, schedule unknown or inactive</li>
        <li>Miss — missed scheduled day</li>
        <li>Off — not scheduled</li>
        <li>Pause — paused</li>
        <li>Arc — archived</li>
        <li>? — unknown schedule</li>
        <li>Due — today, still open</li>
        <li>Later — upcoming</li>
      </ul>
      <p className="text-sm leading-6 text-white" aria-live="polite">
        {selected ? `${longDate(selected.date)}. ${explainDay(selected.facts)}` : "Select a day."}
        {measureLine ? ` ${measureLine}.` : ""}
      </p>
    </div>
  );
}
