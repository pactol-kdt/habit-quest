"use client";

import { AuthGate } from "~/components/habitquest/auth-gate";
import { BrandMark } from "~/components/habitquest/brand-mark";
import { CelebrationOverlay } from "~/components/habitquest/celebration-overlay";
import { OnboardingModal } from "~/components/habitquest/onboarding-modal";
import { FloatingRewardLayer } from "~/components/habitquest/floating-reward-layer";
import { MobileBottomNav } from "~/components/habitquest/mobile-bottom-nav";
import { Navigation } from "~/components/habitquest/navigation";
import { NotificationPermissionPrompt } from "~/components/habitquest/notification-permission-prompt";
import { RewardToastLayer } from "~/components/habitquest/reward-toast-layer";
import { SettlementRecapModal } from "~/components/habitquest/settlement-recap-modal";
import { useHabitQuestHydration } from "~/hooks/use-habitquest-hydration";
import { useHabitQuestReminders } from "~/hooks/use-habitquest-reminders";
import { useHabitQuestStore } from "~/store/habitquest-store";
import { MotionConfig } from "framer-motion";
import { PASSWORD_RESET_ENABLED } from "~/lib/auth/password-reset-enabled";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const THEME_STYLE_KEYS = [
  "--color-bg",
  "--color-bg-muted",
  "--color-cyan",
  "--color-pink",
  "--color-gold",
  "--color-green",
  "--hq-accent-ink",
] as const;

function BootLoader({ message = "Gathering your path…" }: { message?: string }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center px-4">
      <div className="glass-panel relative z-10 flex w-full max-w-md flex-col items-center gap-5 rounded-[1.25rem] px-8 py-12 text-center">
        <BrandMark
          alt="HabitQuest"
          priority
          className="h-20 w-20 rounded-2xl border border-[var(--color-border)] object-cover"
        />
        <h1 className="section-title text-3xl text-white sm:text-4xl">Habit Quest</h1>
        <div
          className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-label={message}
        >
          <div className="hq-boot-bar hq-fill-accent h-full w-2/5 rounded-full" />
        </div>
        <p className="text-sm text-[var(--color-text-muted)]">{message}</p>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useHabitQuestHydration();
  useHabitQuestReminders();

  const pathname = usePathname();
  const authChecked = useHabitQuestStore((state) => state.authChecked);
  const authUser = useHabitQuestStore((state) => state.authUser);
  const guestPlay = useHabitQuestStore((state) => state.guestPlay);
  const hydrated = useHabitQuestStore((state) => state.hydrated);
  const shopItems = useHabitQuestStore((state) => state.shopItems);
  const equippedItems = useHabitQuestStore((state) => state.equippedItems);

  useEffect(() => {
    const root = document.documentElement;
    const theme = shopItems.find((item) => item.id === equippedItems.themeItemId);
    const vars = theme?.themeVars;

    for (const key of THEME_STYLE_KEYS) {
      root.style.removeProperty(key);
    }

    if (!vars) {
      return;
    }

    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
    }

    return () => {
      for (const key of THEME_STYLE_KEYS) {
        root.style.removeProperty(key);
      }
    };
  }, [equippedItems.themeItemId, shopItems]);

  if (!authChecked) {
    return <BootLoader message="Recognizing your traveler…" />;
  }

  if (!authUser && !guestPlay) {
    if (PASSWORD_RESET_ENABLED && pathname === "/reset-password") {
      return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
    }
    return <AuthGate />;
  }

  if (!hydrated) {
    return <BootLoader message="Gathering your path…" />;
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative min-h-screen">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Navigation />
      <RewardToastLayer />
      <FloatingRewardLayer />
      <CelebrationOverlay />
      <OnboardingModal />
      <NotificationPermissionPrompt />
      <SettlementRecapModal />
      <div
        id="main-content"
        tabIndex={-1}
        className="mx-auto min-w-0 w-full max-w-6xl px-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-4 md:px-6 md:pt-5 lg:pb-12"
      >
        {children}
      </div>
      <MobileBottomNav />
    </div>
    </MotionConfig>
  );
}
