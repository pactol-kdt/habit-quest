"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { CosmeticPreview } from "~/components/habitquest/cosmetic-art";
import { useHabitQuestStore } from "~/store/habitquest-store";
import type { CelebrationEvent, CelebrationKind } from "~/types/habitquest";

const KIND_ACCENT: Record<CelebrationKind, string> = {
  "streak-milestone": "from-emerald-400/30 via-cyan-300/20 to-transparent",
  "quest-chapter": "from-pink-400/30 via-violet-300/20 to-transparent",
  comeback: "from-sky-400/30 via-cyan-300/20 to-transparent",
  crit: "from-amber-300/35 via-orange-400/20 to-transparent",
  "season-level": "from-cyan-300/30 via-sky-400/20 to-transparent",
  achievement: "from-violet-400/30 via-amber-300/20 to-transparent",
  unlock: "from-cyan-300/30 via-emerald-300/20 to-transparent",
  shop: "from-amber-300/35 via-cyan-300/15 to-transparent",
};

const KIND_LABEL: Record<CelebrationKind, string> = {
  "streak-milestone": "Streak",
  "quest-chapter": "Quest",
  comeback: "Comeback",
  crit: "Bonus",
  "season-level": "Season",
  achievement: "Achievement",
  unlock: "Unlocked",
  shop: "Purchased",
};

export function CelebrationOverlay() {
  const celebration = useHabitQuestStore((state) => state.celebration);
  const dismissCelebration = useHabitQuestStore((state) => state.dismissCelebration);

  return (
    <AnimatePresence>
      {celebration ? (
        <CelebrationDialog
          key={celebration.id}
          celebration={celebration}
          onClose={dismissCelebration}
        />
      ) : null}
    </AnimatePresence>
  );
}

const CELEBRATION_MS = 6000;

function CelebrationDialog({
  celebration,
  onClose,
}: {
  celebration: CelebrationEvent;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    const timer = window.setTimeout(onClose, CELEBRATION_MS);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const shopItem = useHabitQuestStore((state) =>
    celebration.itemId
      ? (state.shopItems.find((entry) => entry.id === celebration.itemId) ?? null)
      : null,
  );

  return (
        <motion.div
          className="pointer-events-none fixed inset-x-0 top-[calc(4.75rem+env(safe-area-inset-top))] z-[35] flex justify-center px-3 sm:top-24"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
        >
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/15 bg-[rgba(8,14,28,0.94)] p-4 shadow-[0_16px_50px_rgba(0,0,0,0.45)]"
          >
            <div className={`pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b ${KIND_ACCENT[celebration.kind]}`} />
            <div className="relative flex items-start gap-3">
              {shopItem ? (
                <CosmeticPreview
                  item={shopItem}
                  className="h-14 w-14 shrink-0 rounded-2xl border border-white/15 bg-white/5"
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[var(--color-text-muted)]">
                  {KIND_LABEL[celebration.kind]}
                </p>
                <p className="mt-1 text-base font-semibold text-white">{celebration.title}</p>
                {celebration.description ? (
                  <p className="mt-1 text-sm leading-5 text-[var(--color-text-muted)]">{celebration.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Dismiss celebration"
                className="min-h-11 shrink-0 rounded-full px-3 text-sm text-[var(--color-text-muted)] hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        </motion.div>
  );
}
