"use client";

import { useMemo } from "react";
import { listClaimableRewards } from "~/lib/habitquest/claimables";
import { useHabitQuestStore } from "~/store/habitquest-store";

export function useClaimableRewards() {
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
    if (!hydrated) {
      return [];
    }
    return listClaimableRewards({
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
    });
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
