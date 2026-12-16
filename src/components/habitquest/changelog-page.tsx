"use client";

import { useEffect } from "react";
import { GlassCard } from "~/components/habitquest/glass-card";
import { PageHeader } from "~/components/habitquest/page-header";
import {
  CHANGELOG,
  getLatestChangelogEntry,
  markChangelogSeen,
} from "~/lib/habitquest/changelog";

export function ChangelogPage() {
  useEffect(() => {
    const latest = getLatestChangelogEntry();
    if (latest) {
      markChangelogSeen(latest.version);
    }
  }, []);

  return (
    <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
      <PageHeader
        eyebrow="You"
        title="What's new"
        support="A short note when HabitQuest changes. Your habits stay the same."
      />

      <div className="grid min-w-0 gap-4">
        {CHANGELOG.map((entry, index) => (
          <GlassCard key={entry.version} className="min-w-0 rounded-[0.9rem] sm:rounded-[1.15rem]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p className="text-sm text-[var(--color-text-muted)]">Version {entry.version}</p>
              {entry.date ? (
                <p className="text-sm text-[var(--color-text-muted)]">{entry.date}</p>
              ) : null}
              {index === 0 ? (
                <span className="hq-status-ready">Latest</span>
              ) : null}
            </div>
            <h2 className="mt-3 text-xl font-semibold text-white sm:text-2xl">{entry.title}</h2>
            <ul className="mt-4 grid gap-3">
              {entry.changes.map((change) => (
                <li
                  key={change}
                  className="flex min-w-0 gap-3 text-sm leading-6 text-[var(--color-text-muted)]"
                >
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-cyan)]" />
                  <span className="min-w-0 break-words">{change}</span>
                </li>
              ))}
            </ul>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
