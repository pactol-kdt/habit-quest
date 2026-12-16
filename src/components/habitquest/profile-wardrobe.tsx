"use client";

import { useState } from "react";
import { CosmeticPreview } from "~/components/habitquest/cosmetic-art";
import { GlassCard } from "~/components/habitquest/glass-card";
import { cosmeticObtainLabel } from "~/lib/habitquest/cosmetic-source";
import { cn } from "~/lib/ui/cn";
import type { EquippedItems, ShopCategory, ShopItem } from "~/types/habitquest";

const SECTIONS: Array<{ category: ShopCategory; label: string; equippedKey: keyof EquippedItems }> = [
  { category: "avatar", label: "Avatars", equippedKey: "avatarItemId" },
  { category: "frame", label: "Frames", equippedKey: "frameItemId" },
  { category: "title", label: "Titles", equippedKey: "titleItemId" },
  { category: "theme", label: "Themes", equippedKey: "themeItemId" },
];

export function ProfileWardrobe({
  shopItems,
  equippedItems,
  pendingShopItemIds,
  onEquip,
}: {
  shopItems: ShopItem[];
  equippedItems: EquippedItems;
  pendingShopItemIds: string[];
  onEquip: (itemId: string) => void;
}) {
  const [category, setCategory] = useState<ShopCategory>("avatar");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const section = SECTIONS.find((entry) => entry.category === category) ?? SECTIONS[0]!;
  const equippedId = equippedItems[section.equippedKey];
  const items = shopItems
    .filter((item) => item.category === section.category)
    .slice()
    .sort((left, right) => Number(right.owned) - Number(left.owned));
  const selected =
    items.find((item) => item.id === selectedId) ??
    items.find((item) => item.id === equippedId) ??
    null;
  const pending = selected ? pendingShopItemIds.includes(selected.id) : false;

  return (
    <GlassCard className="min-w-0 rounded-[0.9rem] sm:rounded-[1.15rem] p-4 md:p-6">
      <div
        role="tablist"
        aria-label="Cosmetic types"
        className="scrollbar-none flex min-w-0 max-w-full snap-x gap-2 overflow-x-auto pb-1"
      >
        {SECTIONS.map((entry) => {
          const active = entry.category === section.category;
          return (
            <button
              key={entry.category}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setCategory(entry.category);
                setSelectedId(null);
              }}
              className={cn("hq-tab shrink-0 snap-start", active && "hq-tab-active")}
            >
              {entry.label}
            </button>
          );
        })}
      </div>

      <div className="mt-5 min-h-16 min-w-0">
        {selected ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold text-white">{selected.name}</p>
              <p className="mt-0.5 break-words text-sm text-[var(--color-text-muted)]">
                {cosmeticObtainLabel(selected)}
              </p>
            </div>
            {selected.owned ? (
              selected.id === equippedId ? (
                <span className="hq-chip-accent inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 py-2 text-sm font-semibold">
                  Equipped
                </span>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onEquip(selected.id)}
                  className="hq-btn-accent min-h-10 shrink-0 rounded-full px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60"
                >
                  {pending ? "Saving…" : "Equip"}
                </button>
              )
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Choose one.</p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        {items.map((item) => {
          const isSelected = selected?.id === item.id;
          const isEquipped = item.id === equippedId;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.name}
              aria-pressed={isSelected}
              onClick={() => setSelectedId(item.id)}
              className={cn(
                "size-16 shrink-0 overflow-hidden rounded-2xl border border-white/10 transition",
                !item.owned && "opacity-45 grayscale",
                isEquipped && "ring-2 ring-[var(--color-cyan)]",
                isSelected && "border-white",
              )}
            >
              <CosmeticPreview item={item} className="h-full w-full rounded-none border-0" />
            </button>
          );
        })}
      </div>
    </GlassCard>
  );
}
