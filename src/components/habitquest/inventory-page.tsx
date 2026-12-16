"use client";

import Link from "next/link";
import { PageHeader } from "~/components/habitquest/page-header";
import { ProfileWardrobe } from "~/components/habitquest/profile-wardrobe";
import { PAGE_HEROES } from "~/lib/habitquest/copy";
import { useHabitQuestStore } from "~/store/habitquest-store";

export function InventoryPage() {
  const {
    hydrated,
    shopItems,
    equippedItems,
    equipShopItem,
    pendingShopItemIds,
  } = useHabitQuestStore((state) => state);
  const hero = PAGE_HEROES.inventory;

  if (!hydrated) {
    return (
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 pt-1 md:gap-5 md:pt-3">
        <div className="glass-panel h-48 min-w-0 animate-pulse rounded-[0.9rem]" />
      </div>
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 pt-1 md:gap-5 md:pt-3">
      <PageHeader
        eyebrow={hero.eyebrow}
        title={hero.title}
        support={hero.support}
        actions={
          <Link href="/profile" className="hq-btn-secondary inline-flex min-h-11 items-center rounded-full px-4 text-sm">
            Back to Profile
          </Link>
        }
      />

      <ProfileWardrobe
        shopItems={shopItems}
        equippedItems={equippedItems}
        pendingShopItemIds={pendingShopItemIds}
        onEquip={equipShopItem}
      />
    </div>
  );
}
