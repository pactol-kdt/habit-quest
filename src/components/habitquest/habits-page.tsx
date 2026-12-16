"use client";

import { useMemo, useState } from "react";
import { GlassCard } from "~/components/habitquest/glass-card";
import { HabitFormModal } from "~/components/habitquest/habit-form-modal";
import { HabitList } from "~/components/habitquest/habit-list";
import { PageHeader } from "~/components/habitquest/page-header";
import { PAGE_HEROES } from "~/lib/habitquest/copy";
import { replayTutorial } from "~/lib/habitquest/tutorial";
import { cn } from "~/lib/ui/cn";
import {
  getDueHabitsForDate,
  getTodayDateKey,
  hasCompletionForDate,
} from "~/lib/habitquest/utils";
import { sortHabitsByLoop } from "~/lib/habitquest/habit-loop";
import { previewUndoWalletImpact } from "~/lib/habitquest/habit-mutations";
import { useHabitQuestStore } from "~/store/habitquest-store";
import type { Habit } from "~/types/habitquest";

type HabitsFilter = "all" | "due" | "completed" | "paused" | "archived";

export function HabitsPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [filter, setFilter] = useState<HabitsFilter>("all");

  const {
    hydrated,
    habits,
    completions,
    createHabit,
    updateHabit,
    deleteHabit,
    archiveHabit,
    restoreHabit,
    pauseHabit,
    resumeHabit,
    completeHabitForToday,
    uncompleteHabitForToday,
    recordCompletionReflection,
    pendingHabitIds,
    pendingHabitActions,
    projectSave,
  } = useHabitQuestStore((state) => state);

  const today = getTodayDateKey();
  const dueHabits = useMemo(() => getDueHabitsForDate(habits, today), [habits, today]);
  const dueHabitIds = useMemo(() => new Set(dueHabits.map((habit) => habit.id)), [dueHabits]);

  function evaluateUndo(habitId: string) {
    if (!hydrated) {
      return null;
    }
    const preview = previewUndoWalletImpact(projectSave(), habitId, today);
    if (!preview.ok || !preview.goesNegative) {
      return null;
    }
    return { clawback: preview.clawback, coinsAfter: preview.coinsAfter };
  }

  const completedHabitIds = useMemo(
    () =>
      new Set(
        habits
          .filter((habit) => hasCompletionForDate(completions, habit.id, today))
          .map((habit) => habit.id),
      ),
    [completions, habits, today],
  );

  const activeHabits = useMemo(
    () => habits.filter((habit) => !habit.archivedAt),
    [habits],
  );
  const pausedHabits = useMemo(
    () => activeHabits.filter((habit) => Boolean(habit.pausedAt)),
    [activeHabits],
  );
  const archivedHabits = useMemo(
    () => habits.filter((habit) => Boolean(habit.archivedAt)),
    [habits],
  );

  const visibleHabits = useMemo(() => {
    if (filter === "due") {
      return sortHabitsByLoop(dueHabits, { completedIds: completedHabitIds });
    }

    if (filter === "completed") {
      return sortHabitsByLoop(activeHabits.filter((habit) => completedHabitIds.has(habit.id)));
    }

    if (filter === "paused") {
      return sortHabitsByLoop(pausedHabits);
    }

    if (filter === "archived") {
      return sortHabitsByLoop(archivedHabits);
    }

    return sortHabitsByLoop(activeHabits, { completedIds: completedHabitIds });
  }, [activeHabits, archivedHabits, completedHabitIds, dueHabits, filter, pausedHabits]);

  if (!hydrated) {
    return (
      <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
        <div className="glass-panel h-40 animate-pulse rounded-[0.9rem]" />
      </div>
    );
  }

  const hero = PAGE_HEROES.habits;

  return (
    <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
      <PageHeader
        eyebrow={hero.eyebrow}
        title={hero.title}
        support={
          <>
            {hero.support}{" "}
            <button
              type="button"
              onClick={() => replayTutorial()}
              className="text-[var(--color-cyan)] underline-offset-2 hover:underline"
            >
              How to play
            </button>
          </>
        }
        actions={
          <button
            type="button"
            onClick={() => {
              setEditingHabit(null);
              setModalOpen(true);
            }}
            className="min-h-11 w-full rounded-[0.75rem] hq-btn-accent px-4 text-sm font-semibold sm:w-auto"
          >
            Add a habit
          </button>
        }
      />

      <GlassCard className="min-w-0 overflow-hidden">
        <div className="scrollbar-none -mx-1 mb-3 flex max-w-full snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-1 pb-1 touch-pan-x sm:flex-wrap sm:overflow-visible sm:pb-0">
          {(
            [
              ["all", `All (${activeHabits.length})`],
              ["due", `Due today (${dueHabits.length})`],
              ["completed", `Done today (${completedHabitIds.size})`],
              ["paused", `Paused (${pausedHabits.length})`],
              ["archived", `Archived (${archivedHabits.length})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={cn("hq-tab shrink-0 snap-start", filter === value && "hq-tab-active")}
            >
              {label}
            </button>
          ))}
        </div>

        <HabitList
          habits={visibleHabits}
          allHabits={habits}
          completedHabitIds={completedHabitIds}
          pendingHabitIds={pendingHabitIds}
          pendingHabitActions={pendingHabitActions}
          showDueBadge
          dueHabitIds={dueHabitIds}
          emptyMessage={
            filter === "all"
              ? "No habits yet. Add one to start today's list."
              : filter === "due"
                ? "Nothing is due today. Browse All, or add a daily habit."
                : filter === "paused"
                  ? "No habits are paused."
                  : filter === "archived"
                    ? "No archived habits. Archiving hides a habit without deleting its history."
                    : "Nothing finished today yet. Finish a due habit on Today to see it here."
          }
          emptyActionLabel={filter === "all" || filter === "due" ? "Add a habit" : undefined}
          onEmptyAction={
            filter === "all" || filter === "due"
              ? () => {
                  setEditingHabit(null);
                  setModalOpen(true);
                }
              : undefined
          }
          onComplete={completeHabitForToday}
          onCompleteMinimum={(habitId) => completeHabitForToday(habitId, { minimum: true })}
          onReflect={recordCompletionReflection}
          completions={completions}
          dateKey={today}
          onUncomplete={uncompleteHabitForToday}
          evaluateUndo={evaluateUndo}
          onEdit={(habit) => {
            setEditingHabit(habit);
            setModalOpen(true);
          }}
          onDelete={deleteHabit}
          onArchive={archiveHabit}
          onRestore={restoreHabit}
          onPause={pauseHabit}
          onResume={resumeHabit}
          showMastery
          presentation="manage"
        />
      </GlassCard>

      <HabitFormModal
        open={modalOpen}
        habit={editingHabit}
        habits={habits}
        onClose={() => setModalOpen(false)}
        onSubmit={(values) => {
          if (editingHabit) {
            updateHabit(editingHabit.id, values);
            return;
          }
          createHabit(values);
        }}
      />
    </div>
  );
}
