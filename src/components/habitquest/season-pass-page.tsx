"use client";

import Link from "next/link";
import { ChallengeCard } from "~/components/habitquest/challenge-card";
import { GlassCard } from "~/components/habitquest/glass-card";
import { PageHeader } from "~/components/habitquest/page-header";
import { CurrencyAmount } from "~/components/habitquest/icons/currency-amount";
import { QuestChapterCard } from "~/components/habitquest/quest-chapter-card";
import { PAGE_HEROES } from "~/lib/habitquest/copy";
import { SEASON_PASS_XP_PER_LEVEL } from "~/lib/habitquest/constants";
import { cn } from "~/lib/ui/cn";
import { getActiveQuestArc } from "~/lib/habitquest/rewards";
import { formatNumber, isFeatureUnlocked, selectCurrentChallenge } from "~/lib/habitquest/utils";
import { useEffectiveProgress } from "~/hooks/use-effective-progress";
import { useHabitQuestStore } from "~/store/habitquest-store";

export function SeasonPassPage() {
  const {
    seasonPass: settledSeasonPass,
    rewardSystems,
    levelUnlocks,
    challenges,
    shopItems,
    claimSeasonPassLevel,
    claimChallengeReward,
    claimQuestArcReward,
    claimAllRewards,
    pendingClaimIds,
    hydrated,
  } = useHabitQuestStore((state) => state);
  const { seasonPass, questArcs } = useEffectiveProgress();
  const hero = PAGE_HEROES.season;
  const monthlyChallenge = selectCurrentChallenge(challenges, "monthly");
  const monthlyUnlocked = isFeatureUnlocked(levelUnlocks, "monthly-challenges");
  const monthlyRequiredLevel = levelUnlocks.find(
    (unlock) => unlock.feature === "monthly-challenges",
  )?.requiredLevel;
  const questUnlocked = isFeatureUnlocked(levelUnlocks, "quest-arcs");
  const questRequiredLevel = levelUnlocks.find((unlock) => unlock.feature === "quest-arcs")?.requiredLevel;
  const activeArc = getActiveQuestArc(questArcs);
  const questLockLabel = `Unlocks at level ${questRequiredLevel ?? 3}`;
  const monthlyLockLabel = `Available from level ${monthlyRequiredLevel ?? 1}`;

  const seasonUnlocked = isFeatureUnlocked(levelUnlocks, "season-pass");
  const seasonXpIntoLevel = seasonPass.xp % SEASON_PASS_XP_PER_LEVEL;
  const seasonProgressPercent = (seasonXpIntoLevel / SEASON_PASS_XP_PER_LEVEL) * 100;
  const claimableSeason = settledSeasonPass.rewards.filter(
    (reward) =>
      settledSeasonPass.level >= reward.level &&
      !settledSeasonPass.claimedLevels.includes(reward.level),
  );
  const claimingAllSeason =
    pendingClaimIds.includes("claim-all") ||
    claimableSeason.some((reward) => pendingClaimIds.includes(`season:${reward.level}`));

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
        support={hero.support}
        actions={
          <Link href="/" className="hq-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 text-sm">
            Walk today&apos;s list
          </Link>
        }
      />
      <GlassCard>
        <div className="grid gap-6 xl:grid-cols-[1.35fr_0.85fr]">
          <div>
            <p className="text-sm leading-6 text-[var(--color-text-muted)]">
              Claim a tier when it is ready. Locked tiers stay visible so the track is easy to follow.
            </p>
          </div>

          <div
            className={cn(
              "rounded-[1.15rem] border border-[var(--color-border)] bg-[var(--color-bg)] p-5",
              !seasonUnlocked && "opacity-70",
            )}
          >
            <p className="text-xs uppercase tracking-[0.24em] text-[var(--color-text-muted)]">Current season</p>
            <h2 className="mt-2 text-2xl font-semibold text-white md:text-3xl">
              {seasonUnlocked ? seasonPass.seasonKey : "Locked"}
            </h2>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">
              {seasonUnlocked
                ? `Level ${seasonPass.level} · ${formatNumber(seasonPass.xp)} season XP`
                : "Available from level 1"}
            </p>
            {seasonUnlocked ? (
              <p className="mt-3 text-sm text-[var(--color-text)]">
                Seasons finished: {rewardSystems.seasonPassCompletions}
              </p>
            ) : null}
          </div>
        </div>
      </GlassCard>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="grid gap-6">
          <GlassCard className={cn("rounded-[0.9rem] sm:rounded-[1.15rem]", !seasonUnlocked && "opacity-60")}>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.28em] text-[var(--color-text-muted)]">
                  Progress
                </p>
                <h2 className="section-title mt-2 text-2xl text-white">
                  {seasonUnlocked ? `Level ${seasonPass.level}` : "Season locked"}
                </h2>
              </div>
              <p className="text-sm text-[var(--color-text-muted)]">
                {seasonUnlocked
                  ? `${seasonXpIntoLevel}/${SEASON_PASS_XP_PER_LEVEL} XP to next`
                  : "Available from level 1"}
              </p>
            </div>

            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div
                className="hq-fill-accent h-full rounded-full transition-all"
                style={{ width: `${seasonUnlocked ? seasonProgressPercent : 0}%` }}
              />
            </div>

            {seasonUnlocked && claimableSeason.length ? (
              <div className="mt-5 space-y-3">
                {claimableSeason.length > 1 ? (
                  <button
                    type="button"
                    disabled={claimingAllSeason}
                    onClick={() => claimAllRewards(["season"])}
                    className="min-h-11 rounded-full hq-btn-accent px-4 py-2 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {claimingAllSeason
                      ? "Claiming all…"
                      : `Claim all ${claimableSeason.length} tiers`}
                  </button>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {claimableSeason.map((reward) => {
                    const pending =
                      claimingAllSeason || pendingClaimIds.includes(`season:${reward.level}`);
                    return (
                      <button
                        key={reward.level}
                        type="button"
                        disabled={pending}
                        onClick={() => claimSeasonPassLevel(reward.level)}
                        className="hq-chip-accent rounded-full border px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {pending ? "Claiming…" : `Claim Lv ${reward.level} · ${reward.label}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="mt-5 text-sm text-[var(--color-text-muted)]">
                {seasonUnlocked
                  ? "No claimable tiers right now — keep finishing habits."
                  : "Season is available from level 1."}
              </p>
            )}
          </GlassCard>

          {monthlyChallenge ? (
            <GlassCard id="month" className="scroll-mt-24 rounded-[0.9rem] sm:rounded-[1.15rem]">
              <ChallengeCard
                compact
                challenge={monthlyChallenge}
                locked={!monthlyUnlocked}
                lockLabel={monthlyUnlocked ? null : monthlyLockLabel}
                pending={pendingClaimIds.includes(`challenge:${monthlyChallenge.id}`)}
                titleAlreadyOwned={shopItems.some(
                  (item) => item.id === monthlyChallenge.reward.titleItemId && item.owned,
                )}
                onClaim={claimChallengeReward}
              />
            </GlassCard>
          ) : null}

          <GlassCard id="chapter" className="scroll-mt-24 rounded-[0.9rem] sm:rounded-[1.15rem]">
            <QuestChapterCard
              arc={activeArc}
              unlocked={questUnlocked}
              lockLabel={questLockLabel}
              pending={Boolean(activeArc && pendingClaimIds.includes(`quest:${activeArc.id}`))}
              onClaim={claimQuestArcReward}
            />
          </GlassCard>
        </div>

        <GlassCard className="rounded-[0.9rem] sm:rounded-[1.15rem]">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--color-text-muted)]">
            Tier rewards
          </p>
          <h2 className="section-title mt-2 text-2xl text-white">Reward track</h2>
          <div className="mt-5 max-h-[28rem] space-y-3 overflow-y-auto pr-1">
            {seasonPass.rewards.map((reward) => {
              const reached = seasonPass.level >= reward.level;
              const settledReached = settledSeasonPass.level >= reward.level;
              const claimed = settledSeasonPass.claimedLevels.includes(reward.level);
              const pending =
                claimingAllSeason || pendingClaimIds.includes(`season:${reward.level}`);
              const ready = settledReached && !claimed;

              return (
                <div
                  key={reward.level}
                  className={cn(
                    "rounded-3xl border px-4 py-3",
                    claimed
                      ? "border-emerald-300/20 bg-emerald-300/8"
                      : ready
                        ? "hq-card-next"
                        : reached
                          ? "border-amber-300/20 bg-amber-300/8"
                          : "border-white/10 bg-white/4",
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-white">
                        Lv {reward.level} · {reward.label}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--color-text-muted)]">
                        <CurrencyAmount kind="coins" value={reward.coins} prefix="+" size={13} />
                        <span aria-hidden>·</span>
                        <CurrencyAmount kind="exp" value={reward.exp} prefix="+" size={13} />
                      </p>
                    </div>
                    {ready ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => claimSeasonPassLevel(reward.level)}
                        className="hq-btn-accent min-h-10 shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {pending ? "Claiming…" : "Claim"}
                      </button>
                    ) : (
                      <p className={claimed ? "hq-status-done" : "hq-status-locked"}>
                        {claimed ? "Claimed" : "Locked"}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
