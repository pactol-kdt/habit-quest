import { isFeatureUnlocked, selectCurrentChallenge } from "./utils";
import type { HabitQuestData } from "./types";

export type ClaimableKind = "challenge" | "quest" | "season";

export type ClaimableReward = {
  id: string;
  kind: ClaimableKind;
  title: string;
  detail: string;
  href: string;
};

/**
 * Rewards the player can claim now.
 */
export function listClaimableRewards(data: HabitQuestData): ClaimableReward[] {
  const items: ClaimableReward[] = [];

  const currentChallenges = [
    selectCurrentChallenge(data.challenges, "weekly"),
    selectCurrentChallenge(data.challenges, "monthly"),
  ].filter((challenge): challenge is NonNullable<typeof challenge> => Boolean(challenge));

  for (const challenge of currentChallenges) {
    const weeklyOk =
      challenge.period === "weekly" &&
      isFeatureUnlocked(data.levelUnlocks, "weekly-challenges");
    const monthlyOk =
      challenge.period === "monthly" &&
      isFeatureUnlocked(data.levelUnlocks, "monthly-challenges");
    if (!weeklyOk && !monthlyOk) {
      continue;
    }
    if (challenge.completed && !challenge.claimed) {
      items.push({
        id: `challenge:${challenge.id}`,
        kind: "challenge",
        title:
          challenge.period === "weekly"
            ? "15 habits this week"
            : challenge.period === "monthly"
              ? "Monthly climb"
              : challenge.title,
        detail: "Ready to claim",
        href: challenge.period === "weekly" ? "/week#clears" : "/season#month",
      });
    }
  }

  if (isFeatureUnlocked(data.levelUnlocks, "quest-arcs")) {
    for (const arc of data.questArcs) {
      if (arc.completed && !arc.claimed) {
        items.push({
          id: `quest:${arc.id}`,
          kind: "quest",
          title: arc.title,
          detail: "Chapter ready",
          href: "/season#chapter",
        });
      }
    }
  }

  if (isFeatureUnlocked(data.levelUnlocks, "season-pass")) {
    for (const reward of data.seasonPass.rewards) {
      if (
        data.seasonPass.level >= reward.level &&
        !data.seasonPass.claimedLevels.includes(reward.level)
      ) {
        items.push({
          id: `season:${reward.level}`,
          kind: "season",
          title: `Season Lv ${reward.level}`,
          detail: reward.label,
          href: "/season",
        });
      }
    }
  }

  return items;
}
