"use client";

import { motion } from "framer-motion";
import { CosmeticPreview } from "~/components/habitquest/cosmetic-art";
import { GlassCard } from "~/components/habitquest/glass-card";
import { CurrencyAmount } from "~/components/habitquest/icons/currency-amount";
import { RARITY_STYLES } from "~/lib/habitquest/constants";
import { cn } from "~/lib/ui/cn";
import type { ShopItem } from "~/types/habitquest";

interface ShopItemCardProps {
  item: ShopItem;
  locked: boolean;
  lockReason: string | null;
  pending?: boolean;
  coins: number;
  onPurchase: (item: ShopItem) => void;
}

export function ShopItemCard({
  item,
  locked,
  lockReason,
  pending = false,
  coins,
  onPurchase,
}: ShopItemCardProps) {
  const shortfall = Math.max(0, item.price - coins);
  return (
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <GlassCard className={cn("h-full", locked && !item.owned && "opacity-70")}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.14em]",
                  RARITY_STYLES[item.rarity],
                )}
              >
                {item.rarity}
              </span>
            </div>
            <h3 className="mt-2 text-[15px] font-semibold text-white sm:text-lg">{item.name}</h3>
            <p className="mt-1 text-[13px] leading-5 text-[var(--color-text-muted)]">
              {item.description}
            </p>
          </div>
          <CosmeticPreview
            item={item}
            className="h-14 w-14 rounded-[0.75rem] border border-white/10 bg-white/5"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.18em] text-[var(--color-text-muted)]">
          <span className="rounded-full bg-white/5 px-3 py-1">{item.category}</span>
          <span className="rounded-full bg-white/5 px-3 py-1">Lv {item.requiredLevel}</span>
          <span className="inline-flex items-center rounded-full bg-white/5 px-3 py-1 normal-case tracking-normal">
            <CurrencyAmount kind="coins" value={item.price} size={13} />
          </span>
        </div>

        <div className="mt-3">
          {item.owned ? (
            <p className="text-sm font-semibold text-emerald-100">Owned</p>
          ) : locked ? (
            <div className="rounded-2xl border border-amber-300/20 bg-amber-300/8 px-4 py-3 text-sm text-amber-100">
              Locked. {lockReason}
            </div>
          ) : (
            <div className="grid gap-2">
              {shortfall > 0 ? (
                <p className="text-sm text-amber-100">Need {shortfall} more coins.</p>
              ) : (
                <p className="text-sm text-[var(--color-success)]">Enough coins to buy.</p>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() => onPurchase(item)}
                className="min-h-11 rounded-[0.75rem] hq-btn-accent px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pending ? "Purchasing…" : "Purchase"}
              </button>
            </div>
          )}
        </div>
      </GlassCard>
    </motion.div>
  );
}
