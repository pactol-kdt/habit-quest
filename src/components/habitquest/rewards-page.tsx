"use client";

import Link from "next/link";
import { PersonalChallengesPanel } from "~/components/habitquest/personal-challenges-panel";
import { SeasonPassPage } from "~/components/habitquest/season-pass-page";
import { WeekPage } from "~/components/habitquest/week-page";
import { cn } from "~/lib/ui/cn";

export function RewardsPage({ tab }: { tab: "week" | "season" | "personal" }) {
  if (tab === "personal") {
    return (
      <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-2">
        <PersonalChallengesPanel />
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-2">
      <div className="flex flex-wrap gap-2" role="navigation" aria-label="Rewards">
        <Link
          href="/week"
          aria-current={tab === "week" ? "page" : undefined}
          className={cn("hq-tab", tab === "week" && "hq-tab-active")}
        >
          Week
        </Link>
        <Link
          href="/season"
          aria-current={tab === "season" ? "page" : undefined}
          className={cn("hq-tab", tab === "season" && "hq-tab-active")}
        >
          Season
        </Link>
      </div>
      {tab === "week" ? <WeekPage /> : <SeasonPassPage />}
    </div>
  );
}
