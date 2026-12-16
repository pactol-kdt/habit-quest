"use client";

import { useState } from "react";
import Link from "next/link";
import { GlassCard } from "~/components/habitquest/glass-card";
import { PageHeader } from "~/components/habitquest/page-header";
import { ReminderScheduleList } from "~/components/habitquest/reminder-schedule-list";
import { sendTestReminderNow } from "~/hooks/use-habitquest-reminders";
import {
  canFireBrowserReminder,
  getReminderPermission,
  requestReminderPermission,
} from "~/lib/habitquest/reminders";
import {
  disableHabitQuestReminders,
  enableHabitQuestReminders,
} from "~/lib/push/enable-reminders";
import {
  buildReminderBuzzLines,
  REMINDER_NUDGE_TIMING,
  REMINDER_STAYS_QUIET,
} from "~/lib/push/timezone";
import { APP_VERSION } from "~/lib/app-version";
import { PAGE_HEROES } from "~/lib/habitquest/copy";
import { getDueHabitsForDate, getTodayDateKey } from "~/lib/habitquest/utils";
import { useHabitQuestStore } from "~/store/habitquest-store";

const isDev = process.env.NODE_ENV === "development";

export function SettingsPage() {
  const [devNote, setDevNote] = useState<string | null>(null);
  const [reminderNote, setReminderNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { hydrated, settings, habits } = useHabitQuestStore((state) => state);
  const hero = PAGE_HEROES.settings;
  const buzzLines = buildReminderBuzzLines(habits);

  if (!hydrated) {
    return (
      <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
        <div className="glass-panel h-48 animate-pulse rounded-[0.9rem]" />
      </div>
    );
  }

  async function handleDevTestNotification() {
    setBusy(true);
    setDevNote(null);
    try {
      let permission = getReminderPermission();
      if (permission === "default") {
        permission = await requestReminderPermission();
      }
      if (permission !== "granted") {
        setDevNote(
          permission === "unsupported"
            ? "This browser does not support notifications."
            : "Allow notifications in the browser prompt (or site settings), then try again.",
        );
        return;
      }

      const dueCount = getDueHabitsForDate(habits, getTodayDateKey()).length;
      const result = sendTestReminderNow(settings.displayName, dueCount);
      setDevNote(
        result.ok
          ? "Local test notification sent (does not need Web Push / FCM)."
          : result.error,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-3 pt-1 md:gap-5 md:pt-3">
      <PageHeader eyebrow={hero.eyebrow} title={hero.title} support={hero.support} />

      <GlassCard>
        <h2 className="section-title text-2xl text-white">Daily reminder</h2>
        <ReminderScheduleList habits={habits} />
        {buzzLines.length ? (
          <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
            {settings.remindersEnabled ? REMINDER_NUDGE_TIMING : REMINDER_STAYS_QUIET}
          </p>
        ) : settings.remindersEnabled ? null : (
          <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">{REMINDER_STAYS_QUIET}</p>
        )}
        <p className="mt-3">
          <Link href="/habits" className="hq-text-accent text-sm hover:underline">
            {buzzLines.length ? "Set a time on the habit" : "Add a habit"}
          </Link>
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setReminderNote(null);
            try {
              if (settings.remindersEnabled) {
                await disableHabitQuestReminders();
                setReminderNote("Reminders are off.");
                return;
              }
              const result = await enableHabitQuestReminders();
              setReminderNote(result.message);
            } finally {
              setBusy(false);
            }
          }}
          className="mt-5 min-h-11 rounded-full hq-btn-accent px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60"
        >
          {busy
            ? "Working…"
            : settings.remindersEnabled
              ? "Turn reminders off"
              : "Turn reminders on"}
        </button>
        {reminderNote ? <p className="mt-3 text-sm text-[var(--color-text)]">{reminderNote}</p> : null}
      </GlassCard>

      {isDev ? (
        <details className="rounded-[0.9rem] sm:rounded-[1.15rem] border border-dashed border-amber-300/35 bg-amber-300/5 p-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-amber-100">Dev tools</summary>
          <h2 className="section-title mt-3 text-2xl text-white">Test notification</h2>
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">
            Development only. Uses a local browser notification (works even when Chrome blocks Web
            Push / FCM). Keep this tab open.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={handleDevTestNotification}
            className="mt-4 min-h-11 rounded-full hq-btn-accent px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60"
          >
            {busy
              ? "Sending…"
              : canFireBrowserReminder()
                ? "Send local test notification"
                : "Allow + send local test notification"}
          </button>
          {devNote ? <p className="mt-3 text-sm text-[var(--color-text)]">{devNote}</p> : null}
        </details>
      ) : null}

      <GlassCard>
        <h2 className="section-title text-2xl text-white">About</h2>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">
          HabitQuest version{" "}
          <span className="font-medium text-white/90">v{APP_VERSION}</span>
        </p>
      </GlassCard>
    </div>
  );
}
