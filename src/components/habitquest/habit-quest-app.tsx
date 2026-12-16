"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import { ExpProgress } from "~/components/habitquest/exp-progress";
import { GlassCard } from "~/components/habitquest/glass-card";
import { HabitFormModal } from "~/components/habitquest/habit-form-modal";
import { HabitList } from "~/components/habitquest/habit-list";
import { ClaimableRewardsStrip } from "~/components/habitquest/claimable-rewards-strip";
import { StreakDevSlider } from "~/components/habitquest/streak-dev-slider";
import { StreakFlame } from "~/components/habitquest/streak-flame";
import { buildPetSpeechLines } from "~/lib/habitquest/copy";
import { sortHabitsByLoop } from "~/lib/habitquest/habit-loop";
import { previewUndoWalletImpact } from "~/lib/habitquest/habit-mutations";
import { getStreakFireTier } from "~/lib/habitquest/streak-fire-tier";
import {
  getDailyRewardSummary,
  getLevelState,
  getTodayDateKey,
  getWeeklyCompletionCapacity,
  hasCompletionForDate,
  isFeatureUnlocked,
  selectCurrentChallenge,
} from "~/lib/habitquest/utils";
import { PetPortrait, type PetMood } from "~/components/habitquest/pet-card";
import { getPetProgress } from "~/lib/habitquest/pet";
import { PulseOnChange } from "~/components/habitquest/pulse-on-change";
import { useHabitQuestStore } from "~/store/habitquest-store";
import { useEffectiveProgress } from "~/hooks/use-effective-progress";
import type { Habit } from "~/types/habitquest";

function stableSpeechIndex(key: string, length: number) {
  if (length <= 1) {
    return 0;
  }
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % length;
}

export function HabitQuestApp() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [devStreakPreview, setDevStreakPreview] = useState<number | null>(null);
  const [spoken, setSpoken] = useState({ key: "", line: "" });

  const store = useHabitQuestStore((state) => state);
  const { userProgress } = useEffectiveProgress();
  const streakForDisplay = devStreakPreview ?? userProgress.currentStreak;

  const {
    hydrated,
    version,
    habits,
    completions,
    achievements,
    challenges,
    shopItems,
    equippedItems,
    wallet,
    levelUnlocks,
    dailyRewards,
    userProgress: storedProgress,
    settings,
    rewardSystems,
    questArcs,
    seasonPass,
    createHabit,
    updateHabit,
    deleteHabit,
    completeHabitForToday,
    uncompleteHabitForToday,
    recordCompletionReflection,
    pendingHabitIds,
    pendingHabitActions,
  } = store;

  const fullData = useMemo(
    () =>
      hydrated
        ? {
            version,
            habits,
            completions,
            achievements,
            challenges,
            shopItems,
            equippedItems,
            wallet,
            dailyRewards,
            levelUnlocks,
            userProgress: storedProgress,
            settings,
            rewardSystems,
            questArcs,
            seasonPass,
          }
        : null,
    [
      hydrated,
      version,
      habits,
      completions,
      achievements,
      challenges,
      shopItems,
      equippedItems,
      wallet,
      dailyRewards,
      levelUnlocks,
      storedProgress,
      settings,
      rewardSystems,
      questArcs,
      seasonPass,
    ],
  );

  const todayReward = useMemo(
    () => (fullData ? getDailyRewardSummary(dailyRewards, fullData) : null),
    [dailyRewards, fullData],
  );

  const dueHabits = useMemo(
    () => (todayReward ? todayReward.dueHabits : []),
    [todayReward],
  );

  const completedHabitIds = useMemo(
    () =>
      new Set(
        dueHabits
          .filter((habit) =>
            hasCompletionForDate(completions, habit.id, todayReward?.dateKey ?? ""),
          )
          .map((habit) => habit.id),
      ),
    [completions, dueHabits, todayReward?.dateKey],
  );

  const todaysHabits = useMemo(
    () => sortHabitsByLoop(dueHabits, { completedIds: completedHabitIds }),
    [completedHabitIds, dueHabits],
  );

  const levelState = getLevelState(userProgress.totalExp);
  const hasHabits = habits.length > 0;

  function openCreateModal() {
    setEditingHabit(null);
    setModalOpen(true);
  }

  function openEditModal(habit: Habit) {
    setEditingHabit(habit);
    setModalOpen(true);
  }

  function evaluateUndo(habitId: string) {
    if (!fullData) {
      return null;
    }
    const preview = previewUndoWalletImpact(fullData, habitId);
    if (!preview.ok || !preview.goesNegative) {
      return null;
    }
    return { clawback: preview.clawback, coinsAfter: preview.coinsAfter };
  }

  if (!hydrated || !todayReward) {
    return (
      <main className="grid min-w-0 gap-3 pt-3 md:gap-6 md:pt-2">
        <div className="glass-panel h-28 animate-pulse rounded-[0.9rem]" />
        <div className="glass-panel h-48 animate-pulse rounded-[0.9rem]" />
      </main>
    );
  }

  const displayName = settings.displayName.trim();
  const streakTier = getStreakFireTier(streakForDisplay);
  const today = getTodayDateKey();
  const dueCount = todayReward.dueHabits.length;
  const petMood: PetMood =
    dueCount <= 0 ? "rest" : todayReward.completedCount >= dueCount ? "proud" : "cheer";
  const speechLines = buildPetSpeechLines({
    name: displayName,
    done: todayReward.completedCount,
    due: dueCount,
  });
  const speechKey = `${today}:${todayReward.completedCount}:${dueCount}:${speechLines.join("|")}`;
  let petLine = spoken.line;
  if (spoken.key !== speechKey) {
    petLine = speechLines[stableSpeechIndex(speechKey, speechLines.length)] ?? speechLines[0] ?? "";
    setSpoken({ key: speechKey, line: petLine });
  }

  const weeklyChallenge = selectCurrentChallenge(challenges, "weekly");
  const weeklyUnlocked = isFeatureUnlocked(levelUnlocks, "weekly-challenges");
  const weekRewardReady = Boolean(
    weeklyChallenge && weeklyUnlocked && weeklyChallenge.completed && !weeklyChallenge.claimed,
  );
  const showWeeklyPace = Boolean(
    weeklyChallenge &&
      !weekRewardReady &&
      (weeklyChallenge.progress > 0 ||
        getWeeklyCompletionCapacity(habits) >= weeklyChallenge.target),
  );

  const progressRatio = dueCount === 0 ? 0 : todayReward.completedCount / dueCount;

  return (
    <main className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-2">
      <motion.div
        className="grid min-w-0 gap-3 md:gap-5"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <section className="grid min-w-0 gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="section-title text-[1.4rem] leading-tight text-white sm:text-3xl">Today</h1>
              <p className="mt-0.5 text-[13px] leading-5 text-[var(--color-text-muted)] sm:text-sm">
                {dueCount === 0 ? "Nothing is due. Add a habit or check the roster." : "Your daily adventure"}
              </p>
            </div>
            <span
              className="inline-flex min-h-11 shrink-0 items-center gap-1 text-[15px] text-orange-50"
              title={`${streakForDisplay}-day streak`}
            >
              <StreakFlame tier={streakTier} size="xs" />
              <PulseOnChange value={streakForDisplay}>
                <span className="tabular-nums font-semibold">{streakForDisplay}</span>
              </PulseOnChange>
              <span className="sr-only">{streakForDisplay === 1 ? "day streak" : "days streak"}</span>
            </span>
          </div>

          <GlassCard className="overflow-hidden">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-white">Daily progress</h2>
              <p className="text-[13px] font-semibold tabular-nums text-[var(--color-green)]">
                {dueCount === 0 ? "Clear" : `${todayReward.completedCount} of ${dueCount}`}
              </p>
            </div>
            <div
              className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-label="Today's habits"
              aria-valuemin={0}
              aria-valuemax={dueCount}
              aria-valuenow={todayReward.completedCount}
            >
              <div
                className="h-full rounded-full bg-[var(--color-green)]"
                style={{
                  width: `${dueCount === 0 ? 0 : Math.max(progressRatio * 100, todayReward.completedCount > 0 ? 4 : 0)}%`,
                }}
              />
            </div>
          </GlassCard>

          <div className="flex items-end gap-2">
            <PetPortrait
              stage={getPetProgress(completions.length).stage.id}
              completions={completions.length}
              mood={petMood}
              className="h-10 w-14 shrink-0"
            />
            <p className="relative mb-1 min-w-0 rounded-[0.75rem] bg-white px-2.5 py-1.5 text-[12px] font-semibold leading-4 text-slate-950">
              <span aria-hidden className="absolute -left-1 bottom-2 h-2.5 w-2.5 rotate-45 rounded-[2px] bg-white" />
              {petLine}
            </p>
            <div className="hidden min-w-[10rem] flex-1 lg:block lg:max-w-xs">
              <ExpProgress
                compact
                level={userProgress.level}
                currentExp={levelState.expIntoLevel}
                requiredExp={levelState.requiredExp}
                progressPercent={levelState.progressPercent}
              />
            </div>
          </div>
        </section>

        <section className="grid min-w-0 gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-white">Your habits</h2>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-11 items-center rounded-[0.7rem] px-2 text-[13px] font-semibold text-[var(--color-cyan)]"
            >
              <span aria-hidden>+ </span>Add a habit
            </button>
          </div>

          <HabitList
            habits={todaysHabits}
            allHabits={habits}
            completedHabitIds={completedHabitIds}
            pendingHabitIds={pendingHabitIds}
            pendingHabitActions={pendingHabitActions}
            emptyMessage={
              hasHabits
                ? "Nothing is due today. Add another habit or check Habits."
                : "No habits yet. Add one to start today's quest — attach it to something you already do."
            }
            emptyActionLabel="Add a habit"
            onEmptyAction={openCreateModal}
            onComplete={completeHabitForToday}
            onCompleteMinimum={(habitId) => completeHabitForToday(habitId, { minimum: true })}
            onReflect={recordCompletionReflection}
            completions={completions}
            dateKey={today}
            onUncomplete={uncompleteHabitForToday}
            evaluateUndo={evaluateUndo}
            onEdit={openEditModal}
            onDelete={deleteHabit}
          />
        </section>

        <ClaimableRewardsStrip />

        {showWeeklyPace && weeklyChallenge ? (
          <Link
            href="/week"
            className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-[var(--color-border)] bg-white/4 px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-cyan)]"
          >
            <span className="text-[var(--color-text-muted)]">This week</span>
            <span className="hq-text-accent tabular-nums">
              {weeklyChallenge.progress}/{weeklyChallenge.target}
            </span>
          </Link>
        ) : null}

        <StreakDevSlider
          liveStreak={userProgress.currentStreak}
          previewStreak={devStreakPreview}
          onPreviewChange={setDevStreakPreview}
        />
      </motion.div>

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
    </main>
  );
}
