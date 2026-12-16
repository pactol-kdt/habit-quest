"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { useDialogA11y } from "~/hooks/use-dialog-a11y";
import { cn } from "~/lib/ui/cn";
import { useClaimableRewards } from "~/hooks/use-claimable-rewards";
import { useIncomingFriendRequestCount } from "~/hooks/use-incoming-friend-requests";
import { useChangelogUnseen } from "~/hooks/use-changelog-seen";
import { useHabitQuestStore } from "~/store/habitquest-store";

const tabs = [
  { id: "today", href: "/", label: "Today", icon: HomeIcon },
  { id: "habits", href: "/habits", label: "Habits", icon: HabitsIcon },
  { id: "goals", href: "/personal", label: "Goals", icon: GoalsIcon },
  { id: "rewards", href: "/week", label: "Rewards", icon: SeasonIcon },
  { id: "you", href: null, label: "You", icon: ProfileIcon },
] as const;

const youLinks = [
  { href: "/shop", label: "Shop", hint: "Cosmetics and freezes" },
  { href: "/profile", label: "Profile", hint: "Identity and level" },
  { href: "/inventory", label: "Inventory", hint: "Equip cosmetics" },
  { href: "/achievements", label: "Achievements", hint: "Milestones" },
  { href: "/friends", label: "Friends", hint: "Your circle" },
  { href: "/leaderboard", label: "Streak board", hint: "Rankings" },
  { href: "/guides", label: "Guides", hint: "How it works" },
  { href: "/changelog", label: "What's new", hint: "Recent updates" },
  { href: "/settings", label: "Settings", hint: "Reminders" },
] as const;

function isYouPath(pathname: string) {
  return (
    pathname === "/profile" ||
    pathname === "/inventory" ||
    pathname === "/achievements" ||
    pathname === "/friends" ||
    pathname.startsWith("/friends/") ||
    pathname === "/leaderboard" ||
    pathname === "/guides" ||
    pathname === "/changelog" ||
    pathname === "/settings" ||
    pathname === "/admin"
  );
}

function tabBadgeCount(
  href: string | null,
  claimables: ReturnType<typeof useClaimableRewards>,
) {
  if (href === "/week") {
    return claimables.filter(
      (c) =>
        c.kind === "season" ||
        c.kind === "quest" ||
        (c.kind === "challenge" &&
          (c.href.startsWith("/week") || c.href.startsWith("/season"))),
    ).length;
  }
  return 0;
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const isAdmin = useHabitQuestStore((state) => state.authUser?.role === "admin");
  const claimables = useClaimableRewards();
  const incomingFriendRequests = useIncomingFriendRequestCount();
  const [youOpen, setYouOpen] = useState(false);
  const [sheetPath, setSheetPath] = useState(pathname);
  const changelogUnseen = useChangelogUnseen();
  if (pathname !== sheetPath) {
    setSheetPath(pathname);
    setYouOpen(false);
  }

  const sheetLinks: Array<{ href: string; label: string; hint: string }> = [
    ...youLinks.map((item) => {
      if (item.href === "/changelog" && changelogUnseen) {
        return { ...item, hint: "New" };
      }
      if (item.href === "/friends" && incomingFriendRequests > 0) {
        return {
          ...item,
          hint: incomingFriendRequests === 1 ? "1 request" : `${incomingFriendRequests} requests`,
        };
      }
      return item;
    }),
    ...(isAdmin ? [{ href: "/admin", label: "Admin", hint: "Catalog and roles" }] : []),
  ];

  return (
    <>
      {youOpen ? (
        <NavSheet
          title="You"
          links={sheetLinks}
          pathname={pathname}
          onClose={() => setYouOpen(false)}
        />
      ) : null}

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-border)] bg-[var(--color-bg)] px-1.5 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 lg:hidden"
        aria-label="Primary"
      >
        <div className="mx-auto flex max-w-lg items-stretch justify-around gap-0.5">
          {tabs.map((tab) => {
            const isYouTab = tab.href === null;
            const active = isYouTab
              ? youOpen || isYouPath(pathname)
              : tab.id === "rewards"
                ? pathname === "/week" || pathname === "/season"
                : tab.href === "/"
                  ? pathname === "/"
                  : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            const Icon = tab.icon;

            if (isYouTab) {
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-expanded={youOpen}
                  onClick={() => setYouOpen((current) => !current)}
                  className={cn(
                    "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[10px] transition sm:text-xs",
                    active
                      ? "bg-[color-mix(in_srgb,var(--color-cyan)_16%,transparent)] text-[var(--color-cyan)]"
                      : "text-[var(--color-text-muted)] active:bg-white/5",
                  )}
                >
                  <span className="relative">
                    <Icon />
                    {incomingFriendRequests + (changelogUnseen ? 1 : 0) > 0 ? (
                      <span className="absolute -right-2.5 -top-1 rounded-full bg-amber-300/25 px-1 text-[9px] font-semibold text-amber-100">
                        {incomingFriendRequests + (changelogUnseen ? 1 : 0) > 9
                          ? "9+"
                          : incomingFriendRequests + (changelogUnseen ? 1 : 0)}
                      </span>
                    ) : null}
                  </span>
                  {tab.label}
                </button>
              );
            }

            const badge = tabBadgeCount(tab.href, claimables);

            return (
              <Link
                key={tab.id}
                href={tab.href}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                onClick={() => setYouOpen(false)}
                className={cn(
                  "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[10px] transition sm:text-xs",
                  active
                    ? "bg-[color-mix(in_srgb,var(--color-cyan)_16%,transparent)] text-[var(--color-cyan)]"
                    : "text-[var(--color-text-muted)] active:bg-white/5",
                )}
              >
                <span className="relative">
                  <Icon />
                  {badge > 0 ? (
                    <span className="absolute -right-2.5 -top-1 rounded-full bg-amber-300/25 px-1 text-[9px] font-semibold text-amber-100">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  ) : null}
                </span>
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

function NavSheet({
  title,
  links,
  pathname,
  onClose,
}: {
  title: string;
  links: Array<{ href: string; label: string; hint: string }>;
  pathname: string;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(panelRef, onClose);

  return (
    <>
      <button
        type="button"
        aria-label="Close menu"
        className="fixed inset-x-0 bottom-0 top-0 z-40 bg-slate-950/55 backdrop-blur-sm lg:hidden"
        onClick={onClose}
      />
      <div className="fixed inset-x-0 bottom-[calc(4.35rem+env(safe-area-inset-bottom))] z-50 px-3 lg:hidden">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          className="mx-auto max-w-lg overflow-hidden rounded-[0.9rem] border border-[var(--color-border)] bg-[var(--color-bg-muted)] p-2 outline-none"
        >
          <p className="px-3 pb-1 pt-2 text-[11px] uppercase tracking-[0.18em] text-[var(--color-text-muted)]">
            {title}
          </p>
          <div className="grid gap-1">
            {links.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center justify-between rounded-xl px-3 py-2 transition",
                    active
                      ? "bg-white/10 text-white"
                      : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-white",
                  )}
                >
                  <span className="text-sm font-medium">{item.label}</span>
                  <span className="text-xs text-[var(--color-text-muted)]">{item.hint}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}

function iconClass() {
  return "h-[1.15rem] w-[1.15rem]";
}

function HomeIcon() {
  return (
    <svg className={iconClass()} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HabitsIcon() {
  return (
    <svg className={iconClass()} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M8 7h12M8 12h12M8 17h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M4 7.2 5.2 8.5 7 6M4 12.2 5.2 13.5 7 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SeasonIcon() {
  return (
    <svg className={iconClass()} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8v4l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function GoalsIcon() {
  return (
    <svg className={iconClass()} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="7.2" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function ProfileIcon() {
  return (
    <svg className={iconClass()} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5.5 19.2c1.4-3 3.7-4.5 6.5-4.5s5.1 1.5 6.5 4.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
