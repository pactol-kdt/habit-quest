"use client";

import { GlassCard } from "~/components/habitquest/glass-card";
import { CurrencyAmount } from "~/components/habitquest/icons/currency-amount";
import { MAX_STREAK_FREEZES, STREAK_FREEZE_COST } from "~/lib/habitquest/constants";
import { useHabitQuestStore } from "~/store/habitquest-store";

function latestProtectedDay(shieldDates: string[], lastFreezeUsedDate: string | null) {
  const dates = shieldDates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
  if (lastFreezeUsedDate && /^\d{4}-\d{2}-\d{2}/.test(lastFreezeUsedDate)) {
    dates.push(lastFreezeUsedDate.slice(0, 10));
  }
  dates.sort();
  return dates[dates.length - 1] ?? null;
}

export function StreakFreezeCard() {
  const streakFreezes = useHabitQuestStore((state) => state.rewardSystems.streakFreezes);
  const shieldDates = useHabitQuestStore((state) => state.rewardSystems.streakShieldDates);
  const lastFreezeUsedDate = useHabitQuestStore((state) => state.rewardSystems.lastFreezeUsedDate);
  const coins = useHabitQuestStore((state) => state.wallet.totalCoins);
  const pending = useHabitQuestStore((state) => state.pendingClaimIds.includes("streak-freeze"));
  const buyStreakFreeze = useHabitQuestStore((state) => state.buyStreakFreeze);
  const atCapacity = streakFreezes >= MAX_STREAK_FREEZES;
  const short = coins < STREAK_FREEZE_COST;
  const protectedDay = latestProtectedDay(shieldDates, lastFreezeUsedDate);

  return (
    <GlassCard className="rounded-[0.9rem] sm:rounded-[1.15rem] p-4 md:rounded-[0.9rem] md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--color-text-muted)]">
            Streak tool
          </p>
          <h2 className="section-title mt-2 text-2xl text-white">Streak freeze</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
            Held {streakFreezes}/{MAX_STREAK_FREEZES}. A freeze is spent automatically when you miss
            exactly one day and come back the next morning. You don&apos;t tap it. That protected day
            still counts toward the streak.
          </p>
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">
            {protectedDay ? `Last protected day: ${protectedDay}.` : "No protected day yet."}
          </p>
          <p className="mt-2 inline-flex items-center gap-2 text-sm text-amber-100">
            <CurrencyAmount kind="coins" value={STREAK_FREEZE_COST} />
            <span className="text-[var(--color-text-muted)]">each</span>
          </p>
          {atCapacity ? (
            <p className="mt-2 text-sm text-amber-100">
              Inventory is full. A freeze has to be used before you can hold another.
            </p>
          ) : short ? (
            <p className="mt-2 text-sm text-amber-100">
              You have {coins} coins. A freeze costs {STREAK_FREEZE_COST}.
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={buyStreakFreeze}
          disabled={pending}
          aria-busy={pending}
          aria-label={pending ? "Buying a streak freeze" : `Buy a streak freeze for ${STREAK_FREEZE_COST} coins`}
          className="min-h-11 shrink-0 rounded-full border border-white/15 bg-white/5 px-5 py-2 text-sm text-white transition hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Buying…" : "Buy freeze"}
        </button>
      </div>
    </GlassCard>
  );
}
