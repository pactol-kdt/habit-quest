"use client";

import { AchievementGrid } from "~/components/habitquest/achievement-grid";
import { PageHeader } from "~/components/habitquest/page-header";
import { PAGE_HEROES } from "~/lib/habitquest/copy";
import { useHabitQuestStore } from "~/store/habitquest-store";

export function AchievementsPage() {
  const achievements = useHabitQuestStore((state) => state.achievements);
  const unlocked = achievements.filter((achievement) => achievement.unlocked).length;
  const hero = PAGE_HEROES.achievements;

  return (
    <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
      <PageHeader
        eyebrow={hero.eyebrow}
        title={hero.title}
        support={hero.support}
        actions={
          <p className="rounded-full border border-[var(--color-border)] px-4 py-2 text-sm text-white">
            {unlocked} of {achievements.length} unlocked
          </p>
        }
      />

      <AchievementGrid achievements={achievements} />
    </div>
  );
}
