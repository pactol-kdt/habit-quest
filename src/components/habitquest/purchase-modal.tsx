"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useRef } from "react";
import { CosmeticPreview } from "~/components/habitquest/cosmetic-art";
import { CurrencyAmount } from "~/components/habitquest/icons/currency-amount";
import { useDialogA11y } from "~/hooks/use-dialog-a11y";
import type { ShopItem } from "~/types/habitquest";

interface PurchaseModalProps {
  item: ShopItem | null;
  /** Today's habit coins are part of this price, so a later undo can go below zero. */
  reclaimWarning?: boolean;
  onClose: () => void;
  onConfirm: (itemId: string) => void;
}

export function PurchaseModal({ item, reclaimWarning = false, onClose, onConfirm }: PurchaseModalProps) {
  return (
    <AnimatePresence>
      {item ? (
        <PurchaseDialog
          item={item}
          reclaimWarning={reclaimWarning}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      ) : null}
    </AnimatePresence>
  );
}

function PurchaseDialog({
  item,
  reclaimWarning,
  onClose,
  onConfirm,
}: {
  item: ShopItem;
  reclaimWarning: boolean;
  onClose: () => void;
  onConfirm: (itemId: string) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(panelRef, onClose);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-md sm:items-center sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-dialog-title"
        tabIndex={-1}
        className="glass-panel w-full max-w-lg rounded-t-[1.5rem] border border-white/10 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none sm:rounded-[0.9rem] sm:p-6"
        initial={{ y: 14, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 14, opacity: 0, scale: 0.96 }}
        onClick={(event) => event.stopPropagation()}
      >
        {item.exclusive ? (
          <>
            <CosmeticPreview
              item={item}
              className="mx-auto h-24 w-24 rounded-[1.5rem] border border-white/10 bg-white/5"
            />
            <p className="mt-5 text-xs uppercase tracking-[0.28em] text-[var(--color-text-muted)]">
              Exclusive
            </p>
            <h2 id="purchase-dialog-title" className="section-title mt-2 text-2xl text-white sm:text-3xl">
              {item.name}
            </h2>
            <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
              This cosmetic is earned through play, not bought.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 min-h-12 rounded-full border border-white/10 px-5 py-3 text-sm text-[var(--color-text-muted)]"
            >
              Close
            </button>
          </>
        ) : (
          <>
        <CosmeticPreview
          item={item}
          className="mx-auto h-24 w-24 rounded-[1.5rem] border border-white/10 bg-white/5"
        />
        <p className="mt-5 text-xs uppercase tracking-[0.28em] text-[var(--color-text-muted)]">
          Confirm Purchase
        </p>
        <h2 id="purchase-dialog-title" className="section-title mt-2 text-2xl text-white sm:text-3xl">
          {item.name}
        </h2>
        <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
          Spend{" "}
          <CurrencyAmount
            kind="coins"
            value={item.price}
            size={14}
            className="align-middle font-medium text-amber-100"
          />{" "}
          on this {item.category}.
        </p>
        {reclaimWarning ? (
          <p className="mt-3 text-sm leading-6 text-amber-100/90">
            Some of these coins are from habits you finished today. If you undo one of those
            later, the coins come off your balance and it can go below zero. You keep this item.
          </p>
        ) : null}

        <div className="mt-6 grid grid-cols-2 gap-3 sm:flex">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-full border border-white/10 px-5 py-3 text-sm text-[var(--color-text-muted)] transition hover:border-white/20 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(item.id);
              onClose();
            }}
            className="min-h-12 rounded-full hq-btn-accent px-5 py-3 text-sm font-semibold text-slate-950 transition hover:scale-[1.02]"
          >
            Purchase item
          </button>
        </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
