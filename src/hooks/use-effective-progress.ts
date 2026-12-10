"use client";

import { useMemo } from "react";
import {
  getEffectiveQuestArcs,
  getEffectiveSeasonPass,
  getEffectiveUserProgress,
  getEffectiveWalletCoins,
  getPendingComebackPreview,
  getPendingComboPreview,
  getPendingHabitExp,
  getPendingSeasonXp,
} from "~/lib/habitquest/day-settlement";
import { useHabitQuestStore } from "~/store/habitquest-store";

/**
 * Settled level / EXP / coins for UI gates.
 * Pending habit EXP, combo, comeback, and season XP are included
 * once today's Done is applied. Undo today reverses them.
 */
export function useEffectiveProgress() {
  const hydrated = useHabitQuestStore((state) => state.hydrated);
  const version = useHabitQuestStore((state) => state.version);
  const habits = useHabitQuestStore((state) => state.habits);
  const completions = useHabitQuestStore((state) => state.completions);
  const achievements = useHabitQuestStore((state) => state.achievements);
  const challenges = useHabitQuestStore((state) => state.challenges);
  const shopItems = useHabitQuestStore((state) => state.shopItems);
  const equippedItems = useHabitQuestStore((state) => state.equippedItems);
  const wallet = useHabitQuestStore((state) => state.wallet);
  const dailyRewards = useHabitQuestStore((state) => state.dailyRewards);
  const levelUnlocks = useHabitQuestStore((state) => state.levelUnlocks);
  const userProgress = useHabitQuestStore((state) => state.userProgress);
  const settings = useHabitQuestStore((state) => state.settings);
  const rewardSystems = useHabitQuestStore((state) => state.rewardSystems);
  const questArcs = useHabitQuestStore((state) => state.questArcs);
  const seasonPass = useHabitQuestStore((state) => state.seasonPass);

  return useMemo(() => {
    const data = {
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
      userProgress,
      settings,
      rewardSystems,
      questArcs,
      seasonPass,
    };
    if (!hydrated) {
      return {
        userProgress,
        seasonPass,
        walletCoins: wallet.totalCoins,
        questArcs,
        pendingHabitExp: 0,
        pendingSeasonXp: 0,
        pendingCombo: { exp: 0, coins: 0 },
        pendingComeback: { exp: 0, coins: 0 },
      };
    }

    return {
      userProgress: getEffectiveUserProgress(data),
      seasonPass: getEffectiveSeasonPass(data),
      walletCoins: getEffectiveWalletCoins(data),
      questArcs: getEffectiveQuestArcs(data),
      pendingHabitExp: getPendingHabitExp(data),
      pendingSeasonXp: getPendingSeasonXp(data),
      pendingCombo: getPendingComboPreview(data),
      pendingComeback: getPendingComebackPreview(data),
    };
  }, [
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
    userProgress,
    settings,
    rewardSystems,
    questArcs,
    seasonPass,
  ]);
}
