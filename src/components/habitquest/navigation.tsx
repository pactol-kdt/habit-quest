"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "~/components/habitquest/brand-mark";
import { AvatarWithFrame } from "~/components/habitquest/cosmetic-art";
import { GlassCard } from "~/components/habitquest/glass-card";
import { CoinIcon } from "~/components/habitquest/icons/coin-icon";
import { PulseOnChange } from "~/components/habitquest/pulse-on-change";
import { StreakFlame } from "~/components/habitquest/streak-flame";
import { cn } from "~/lib/ui/cn";
import { formatNumber, getLevelState, getProfileDisplay } from "~/lib/habitquest/utils";
import { getStreakFireTier } from "~/lib/habitquest/streak-fire-tier";
import { useEffectiveProgress } from "~/hooks/use-effective-progress";
import { useClaimableRewards } from "~/hooks/use-claimable-rewards";
import { useIncomingFriendRequestCount } from "~/hooks/use-incoming-friend-requests";
import { useChangelogUnseen } from "~/hooks/use-changelog-seen";
import { useHabitQuestStore } from "~/store/habitquest-store";

type NavLink = {
  href: string;
  label: string;
  adminOnly?: boolean;
  activeHrefs?: string[];
  note?: string;
};

const primaryNav: NavLink[] = [
  { href: "/", label: "Today" },
  { href: "/habits", label: "Habits" },
  { href: "/personal", label: "Goals" },
  { href: "/week", label: "Rewards", activeHrefs: ["/week", "/season"] },
  { href: "/shop", label: "Shop" },
];

const youNav: NavLink[] = [
  { href: "/profile", label: "Profile" },
  { href: "/inventory", label: "Inventory" },
  { href: "/achievements", label: "Achievements" },
  { href: "/friends", label: "Friends" },
  { href: "/leaderboard", label: "Streak board" },
  { href: "/guides", label: "Guides" },
  { href: "/changelog", label: "What's new" },
  { href: "/settings", label: "Settings" },
  { href: "/admin", label: "Admin", adminOnly: true },
];

function navLinkClass(active: boolean) {
  return cn(
    "block w-full rounded-2xl px-3 py-2.5 text-left text-sm transition md:px-4",
    active
      ? "bg-white/10 text-white"
      : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-white",
  );
}

function navButtonClass(active: boolean, open: boolean) {
  return cn(
    "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-2 text-sm transition",
    active || open
      ? "bg-white/10 text-white"
      : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-white",
  );
}

type NavMenuProps = {
  label: string;
  items: NavLink[];
  pathname: string;
  isAdmin: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  badgeCount?: number;
};

function NavMenu({
  label,
  items,
  pathname,
  isAdmin,
  open,
  onToggle,
  onClose,
  badgeCount = 0,
}: NavMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const visibleItems = items.filter((item) => !item.adminOnly || isAdmin);
  const active = visibleItems.some(
    (item) => pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`)),
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  return (
    <div ref={menuRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={onToggle}
        className={navButtonClass(active, open)}
      >
        {label}
        {badgeCount > 0 ? (
          <span className="rounded-full bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100">
            <span className="sr-only">{badgeCount} waiting </span>
            {badgeCount > 9 ? "9+" : badgeCount}
          </span>
        ) : null}
        <span
          aria-hidden
          className={cn(
            "text-[10px] transition-transform",
            open ? "rotate-180" : "",
          )}
        >
          ▾
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-[calc(100%+0.35rem)] z-50 min-w-[11rem] rounded-[1.25rem] border border-white/10 bg-slate-950/95 p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.35)] backdrop-blur-xl"
        >
          {visibleItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              role="menuitem"
              onClick={onClose}
              aria-current={pathname === item.href || pathname.startsWith(`${item.href}/`) ? "page" : undefined}
              className={navLinkClass(pathname === item.href || pathname.startsWith(`${item.href}/`))}
            >
              <span className="flex items-center justify-between gap-3">
                <span>{item.label}</span>
                {item.note ? (
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-cyan)]">
                    {item.note}
                  </span>
                ) : null}
              </span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Navigation() {
  const pathname = usePathname();
  const [openMenu, setOpenMenu] = useState<"you" | null>(null);
  const { hydrated, shopItems, equippedItems, settings, authUser, wallet, exitGuestPlay } =
    useHabitQuestStore((state) => state);
  const { userProgress } = useEffectiveProgress();
  const claimables = useClaimableRewards();
  const incomingFriendRequests = useIncomingFriendRequestCount();
  const spendableCoins = wallet.totalCoins;
  const currentStreak = userProgress.currentStreak;
  const streakTier = getStreakFireTier(currentStreak);
  const streakLabel =
    currentStreak === 1 ? "1-day streak" : `${currentStreak}-day streak`;
  const profile = getProfileDisplay(shopItems, equippedItems);
  const displayName = settings.displayName.trim() || profile.title?.name || "Unranked Adventurer";
  const isAdmin = authUser?.role === "admin";
  const changelogUnseen = useChangelogUnseen();
  const youItems = youNav.map((item) => {
    if (item.href === "/changelog" && changelogUnseen) {
      return { ...item, note: "New" };
    }
    if (item.href === "/friends" && incomingFriendRequests > 0) {
      return { ...item, note: incomingFriendRequests > 9 ? "9+" : String(incomingFriendRequests) };
    }
    return item;
  });
  const youBadge = incomingFriendRequests + (changelogUnseen ? 1 : 0);
  const levelState = getLevelState(userProgress.totalExp);
  const expWidth = `${Math.max(levelState.progressPercent, hydrated ? 4 : 0)}%`;

  const [menuPath, setMenuPath] = useState(pathname);
  if (pathname !== menuPath) {
    setMenuPath(pathname);
    setOpenMenu(null);
  }

  return (
    <>
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[color-mix(in_srgb,var(--color-bg)_92%,transparent)] px-4 pb-2.5 pt-[max(0.55rem,env(safe-area-inset-top))] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex max-w-6xl items-center gap-2.5">
        <Link
          href="/profile"
          prefetch={false}
          aria-label={`Open profile for ${displayName}`}
          title="Open profile"
          className="flex h-11 w-11 shrink-0 items-center justify-center"
        >
          <AvatarWithFrame
            avatar={profile.avatar}
            frame={profile.frame}
            className="h-10 w-10 border border-white/10"
          />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold leading-5 text-white">{displayName}</p>
          <p className="text-[12px] leading-4 text-[var(--color-text-muted)]">
            Level {hydrated ? userProgress.level : "…"}
          </p>
        </div>
        {!authUser ? (
          <button
            type="button"
            onClick={() => exitGuestPlay("keep")}
            className="min-h-11 shrink-0 rounded-[0.7rem] border border-[var(--color-border)] bg-white/5 px-2.5 text-[12px] text-white"
            aria-label="Save progress"
            title="Create an account to keep this device's progress"
          >
            Save
          </button>
        ) : null}
        <Link
          href="/shop"
          prefetch={false}
          aria-label="Open shop"
          title="Open shop"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[0.7rem] px-1 text-[13px] text-[var(--color-gold)]"
        >
          <PulseOnChange value={hydrated ? spendableCoins : -1} className="gap-1">
            <CoinIcon size={15} title="Coins" />
            <span className="tabular-nums font-semibold">
              {hydrated ? formatNumber(spendableCoins) : "..."}
            </span>
          </PulseOnChange>
          <span className="flex h-9 w-9 items-center justify-center rounded-[0.65rem] border border-white/10 text-[var(--color-text-muted)]">
            <ShopBagIcon />
          </span>
        </Link>
      </div>
      <div
        className="mx-auto mt-2 h-1.5 max-w-6xl overflow-hidden rounded-full bg-white/20"
        role="progressbar"
        aria-label={`Level ${userProgress.level} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={hydrated ? Math.round(levelState.progressPercent) : 0}
      >
        <div className="hq-fill-accent h-full rounded-full" style={{ width: expWidth }} />
      </div>
    </header>
    <header className="sticky top-0 z-40 hidden px-3 pt-3 md:px-6 lg:block">
      <GlassCard className="mx-auto max-w-6xl rounded-[1.15rem] px-2.5 py-2 sm:px-3 sm:py-2.5 md:px-4">
        <div className="flex flex-row items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2 lg:gap-3">
            <Link
              href="/"
              prefetch={false}
              className="flex shrink-0 items-center gap-2 text-white sm:gap-2.5"
            >
              <BrandMark className="h-8 w-8 rounded-lg border border-white/10 object-cover sm:h-9 sm:w-9 md:h-10 md:w-10" />
              <span className="section-title sr-only text-lg xl:not-sr-only xl:inline xl:text-2xl">
                HabitQuest
              </span>
            </Link>
            <motion.div
              key={currentStreak}
              initial={{ scale: 0.95, opacity: 0.6 }}
              animate={{ scale: 1, opacity: 1 }}
              title={hydrated ? streakLabel : "Streak"}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-orange-300/25 bg-orange-400/10 px-2 py-1.5 text-[11px] text-orange-50 sm:gap-1.5 sm:px-2.5 sm:text-sm"
            >
              <StreakFlame tier={streakTier} size="xs" />
              <PulseOnChange value={hydrated ? currentStreak : -1}>
                <span className="tabular-nums font-semibold">
                  {hydrated ? currentStreak : "..."}
                </span>
              </PulseOnChange>
              <span className="sr-only">
                {hydrated ? ` ${currentStreak === 1 ? "day" : "days"} streak` : " streak"}
              </span>
            </motion.div>
            <nav className="hidden min-w-0 items-center gap-1 lg:flex">
              {primaryNav.map((item) => {
                const active = item.activeHrefs
                  ? item.activeHrefs.includes(pathname)
                  : pathname === item.href;
                const weekClaims = claimables.filter(
                  (c) => c.kind === "challenge" && c.href.startsWith("/week"),
                ).length;
                const seasonClaims = claimables.filter(
                  (c) =>
                    c.kind === "season" ||
                    c.kind === "quest" ||
                    (c.kind === "challenge" && c.href.startsWith("/season")),
                ).length;
                const badge = item.href === "/week" ? weekClaims + seasonClaims : 0;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={cn(navButtonClass(active, false), "min-h-11")}
                  >
                    {item.label}
                    {badge > 0 ? (
                      <span className="ml-1.5 rounded-full bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100">
                        <span className="sr-only">{badge} ready to claim </span>
                        {badge > 9 ? "9+" : badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}

              <NavMenu
                label="You"
                items={youItems}
                pathname={pathname}
                isAdmin={isAdmin}
                open={openMenu === "you"}
                badgeCount={youBadge}
                onToggle={() =>
                  setOpenMenu((current) => (current === "you" ? null : "you"))
                }
                onClose={() => setOpenMenu(null)}
              />
            </nav>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-3">
            {!authUser ? (
              <button
                type="button"
                onClick={() => exitGuestPlay("keep")}
                className="min-h-11 shrink-0 rounded-full border border-[var(--color-border)] bg-white/5 px-2.5 py-1.5 text-[11px] text-white transition hover:border-white/25 sm:px-3 sm:text-xs"
                aria-label="Save progress"
                title="Create an account to keep this device's progress"
              >
                <span className="sm:hidden">Save</span>
                <span className="hidden sm:inline">Save progress</span>
              </button>
            ) : null}
            <Link
              href="/shop"
              prefetch={false}
              className="hq-chip-gold inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] sm:gap-2 sm:px-4 sm:py-2 sm:text-sm"
              title="Open shop"
            >
              <PulseOnChange value={hydrated ? spendableCoins : -1} className="gap-1.5">
                <CoinIcon size={14} className="sm:hidden" title="Coins" />
                <CoinIcon size={16} className="hidden sm:block" title="Coins" />
                <span className="tabular-nums">
                  {hydrated ? formatNumber(spendableCoins) : "..."}
                </span>
              </PulseOnChange>
            </Link>
            <Link
              href="/profile"
              prefetch={false}
              aria-label={`Open profile for ${displayName}`}
              title="Open profile"
              className="flex min-w-0 max-w-[7.5rem] items-center gap-1.5 rounded-full border border-white/10 bg-white/5 p-1 transition hover:border-white/20 sm:max-w-none sm:gap-3 sm:py-2 sm:pl-2 sm:pr-4"
            >
              <AvatarWithFrame
                avatar={profile.avatar}
                frame={profile.frame}
                className="h-9 w-9 shrink-0 border border-white/10 sm:h-11 sm:w-11"
              />
              <div className="hidden min-w-0 flex-1 leading-tight pr-1.5 xl:block">
                <p className="truncate text-[10px] font-medium text-white sm:hidden">Profile</p>
                <p className="hidden truncate text-sm font-medium text-white sm:block">
                  {displayName}
                </p>
                <p className="truncate text-[10px] text-[var(--color-text-muted)] sm:text-xs">
                  {profile.title?.name ? (
                    <>
                      <span className="hidden text-white/90 sm:inline sm:text-[var(--color-text-muted)]">
                        {profile.title.name}
                      </span>
                      <span className="hidden sm:inline">{` • Level ${userProgress.level}`}</span>
                      <span className="sm:hidden">{`Lv ${userProgress.level}`}</span>
                    </>
                  ) : (
                    <>
                      <span className="sm:hidden">Lv {userProgress.level}</span>
                      <span className="hidden sm:inline">Level {userProgress.level}</span>
                    </>
                  )}
                </p>
              </div>
            </Link>
          </div>
        </div>
      </GlassCard>
    </header>
    </>
  );
}

function ShopBagIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 8h12l-1 11H7L6 8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 8V7a3 3 0 0 1 6 0v1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
