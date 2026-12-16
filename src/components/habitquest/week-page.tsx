"use client";

import Link from "next/link";
import { ChallengeCard } from "~/components/habitquest/challenge-card";
import { PageHeader } from "~/components/habitquest/page-header";
import { WeeklyReviewCard } from "~/components/habitquest/weekly-review-card";
import { PAGE_HEROES } from "~/lib/habitquest/copy";
import { getWeeklyCompletionCapacity, isFeatureUnlocked, selectCurrentChallenge } from "~/lib/habitquest/utils";
import { useHabitQuestStore } from "~/store/habitquest-store";

export function WeekPage() {
  const {
    claimChallengeReward,
    pendingClaimIds,
    hydrated,
    challenges,
    habits,
    shopItems,
    levelUnlocks,
  } = useHabitQuestStore((state) => state);
  const hero = PAGE_HEROES.week;

  const weeklyChallenge = selectCurrentChallenge(challenges, "weekly");
  const weeklyGoalQuiet = Boolean(
    weeklyChallenge &&
      weeklyChallenge.progress === 0 &&
      getWeeklyCompletionCapacity(habits) < weeklyChallenge.target,
  );
  const weeklyUnlocked = isFeatureUnlocked(levelUnlocks, "weekly-challenges");
  const weeklyRequiredLevel = levelUnlocks.find(
    (unlock) => unlock.feature === "weekly-challenges",
  )?.requiredLevel;

  if (!hydrated) {
    return (
      <div className="grid min-w-0 gap-3 md:gap-5">
        <div className="glass-panel h-64 animate-pulse rounded-[0.9rem]" />
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-3 md:gap-5">
      <PageHeader
        eyebrow={hero.eyebrow}
        title={hero.title}
        support={
          <>
            <p>{hero.support}</p>
            {weeklyGoalQuiet ? (
              <p className="mt-2">
                You only need one habit to begin. This week&apos;s larger target can wait until your schedule can reach it.
              </p>
            ) : null}
          </>
        }
        actions={
          <>
            <Link href="/" className="hq-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 text-sm">
              Back to Today
            </Link>
            <Link href="/personal" className="hq-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 text-sm">
              Personal goals
            </Link>
          </>
        }
      />

      {weeklyChallenge ? (
        <div id="clears" className="scroll-mt-24">
          <ChallengeCard
            challenge={weeklyChallenge}
            locked={!weeklyUnlocked}
            lockLabel={
              weeklyUnlocked ? null : `Available from level ${weeklyRequiredLevel ?? 1}`
            }
            claimHref="/"
            pending={pendingClaimIds.includes(`challenge:${weeklyChallenge.id}`)}
            titleAlreadyOwned={shopItems.some(
              (item) => item.id === weeklyChallenge.reward.titleItemId && item.owned,
            )}
            onClaim={claimChallengeReward}
          />
        </div>
      ) : null}

      <WeeklyReviewCard />
    </div>
  );
}
