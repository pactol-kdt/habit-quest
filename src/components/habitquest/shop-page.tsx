"use client";

import { useState } from "react";
import { GlassCard } from "~/components/habitquest/glass-card";
import { PageHeader } from "~/components/habitquest/page-header";
import { CoinIcon } from "~/components/habitquest/icons/coin-icon";
import { PulseOnChange } from "~/components/habitquest/pulse-on-change";
import { ProfilePanel } from "~/components/habitquest/profile-panel";
import { PurchaseModal } from "~/components/habitquest/purchase-modal";
import { ShopItemCard } from "~/components/habitquest/shop-item-card";
import { StreakFreezeCard } from "~/components/habitquest/streak-freeze-card";
import { isStarterCosmetic } from "~/lib/habitquest/catalog";
import { PAGE_HEROES } from "~/lib/habitquest/copy";
import { previewPurchaseUndoRisk } from "~/lib/habitquest/habit-mutations";
import { cn } from "~/lib/ui/cn";
import { getTodayDateKey, isFeatureUnlocked } from "~/lib/habitquest/utils";
import { useEffectiveProgress } from "~/hooks/use-effective-progress";
import { useHabitQuestStore } from "~/store/habitquest-store";
import type { ShopCategory, ShopItem } from "~/types/habitquest";

const categoryLabels: Record<ShopCategory, string> = {
  title: "Titles",
  frame: "Profile Frames",
  avatar: "Avatars",
  theme: "Themes",
};

export function ShopPage() {
  const [selectedCategory, setSelectedCategory] = useState<ShopCategory>("title");
  const [pendingPurchase, setPendingPurchase] = useState<ShopItem | null>(null);

  const {
    shopItems,
    equippedItems,
    levelUnlocks,
    purchaseShopItem,
    pendingShopItemIds,
    wallet,
    challenges,
    achievements,
    habits,
    completions,
    dailyRewards,
    settings,
    version,
    rewardSystems,
    questArcs,
    seasonPass,
    userProgress: settledProgress,
    projectSave,
  } = useHabitQuestStore((state) => state);
  const { userProgress } = useEffectiveProgress();

  const filteredItems = shopItems.filter(
    (item) =>
      item.category === selectedCategory && !item.exclusive && !isStarterCosmetic(item.id),
  );
  const hero = PAGE_HEROES.shop;

  return (
    <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
      <PageHeader
        eyebrow={hero.eyebrow}
        title={hero.title}
        support={hero.support}
        actions={
          <div className="hq-chip-gold inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm">
            <CoinIcon size={15} title="Coins" />
            <PulseOnChange value={wallet.totalCoins}>
              <span className="tabular-nums">{wallet.totalCoins}</span>
            </PulseOnChange>
            <span>spendable</span>
          </div>
        }
      />

      <StreakFreezeCard />

      <div className="grid gap-3 xl:grid-cols-[0.8fr_1.2fr] xl:gap-5">
        <ProfilePanel
          data={{
            version,
            shopItems,
            equippedItems,
            levelUnlocks,
            userProgress: settledProgress,
            wallet,
            habits,
            completions,
            challenges,
            achievements,
            dailyRewards,
            settings,
            rewardSystems,
            questArcs,
            seasonPass,
          }}
        />

        <GlassCard className="h-full overflow-hidden">
          <div className="scrollbar-none -mx-1 mb-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
            {(Object.keys(categoryLabels) as ShopCategory[]).map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                aria-pressed={selectedCategory === category}
                className={cn("hq-tab shrink-0 snap-start", selectedCategory === category && "hq-tab-active")}
              >
                {categoryLabels[category]}
              </button>
            ))}
          </div>

          <div className="max-h-[68vh] overflow-y-auto pr-1 md:max-h-none md:overflow-visible md:pr-0">
            <div className="grid gap-4 md:grid-cols-2">
            {filteredItems.length ? (
              filteredItems.map((item) => {
                const lockedByFeature = item.requiredFeature
                  ? !isFeatureUnlocked(levelUnlocks, item.requiredFeature)
                  : false;
                const lockedByLevel = userProgress.level < item.requiredLevel;
                const locked =
                  (!item.owned && lockedByFeature) || (!item.owned && lockedByLevel);
                const lockReason = lockedByFeature
                  ? `Requires ${item.requiredLevel} and a feature unlock.`
                  : lockedByLevel
                    ? `Unlocks at level ${item.requiredLevel}.`
                    : null;

                return (
                  <ShopItemCard
                    key={item.id}
                    item={item}
                    locked={locked}
                    lockReason={lockReason}
                    pending={pendingShopItemIds.includes(item.id)}
                    coins={wallet.totalCoins}
                    onPurchase={setPendingPurchase}
                  />
                );
              })
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">Nothing for sale here.</p>
            )}
            </div>
          </div>
        </GlassCard>
      </div>

      <PurchaseModal
        item={pendingPurchase}
        reclaimWarning={
          pendingPurchase
            ? previewPurchaseUndoRisk(
                projectSave(),
                pendingPurchase.price,
                getTodayDateKey(),
              ).risksClawback
            : false
        }
        onClose={() => setPendingPurchase(null)}
        onConfirm={purchaseShopItem}
      />
    </div>
  );
}
