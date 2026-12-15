"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { GlassCard } from "~/components/habitquest/glass-card";
import {
  PERSONAL_CHALLENGE_TEMPLATES,
  challengeEndDate,
  formatPersonalAmount,
  personalChallengeDailyAverage,
  personalChallengeHistory,
  personalChallengeRecognition,
  scorePersonalChallenge,
  shiftDateKey,
  trackingForDate,
  type PersonalChallengeDraft,
  type PersonalChallengeKind,
} from "@habitquest/shared";
import { getTodayDateKey } from "~/lib/habitquest/utils";
import { useHabitQuestStore } from "~/store/habitquest-store";
import type { PersonalChallenge } from "~/types/habitquest";

const KIND_LABELS: Record<PersonalChallengeKind, string> = {
  completion: "Finishes",
  "full-finish": "Full finishes",
  quantity: "Quantity",
  counter: "Counter",
  duration: "Duration",
  group: "Several habits",
  consistency: "Consistency",
  streak: "Habit streak",
};

const STATUS_LABELS = {
  scheduled: "Scheduled",
  active: "In progress",
  reached: "Target reached",
  completed: "Completed",
  expired: "Ended",
  cancelled: "Cancelled",
} as const;

export function PersonalChallengesPanel() {
  const habits = useHabitQuestStore((state) => state.habits);
  const completions = useHabitQuestStore((state) => state.completions);
  const dayProgress = useHabitQuestStore((state) => state.dayProgress);
  const challenges = useHabitQuestStore((state) => state.personalChallenges ?? []);
  const refresh = useHabitQuestStore((state) => state.refreshPersonalChallenges);
  const createChallenge = useHabitQuestStore((state) => state.createPersonalChallenge);
  const updateChallenge = useHabitQuestStore((state) => state.updatePersonalChallenge);
  const cancelChallenge = useHabitQuestStore((state) => state.cancelPersonalChallenge);
  const today = getTodayDateKey();
  const data = useMemo(
    () => ({ habits, completions, dayProgress, personalChallenges: challenges }),
    [habits, completions, dayProgress, challenges],
  );
  const scored = useMemo(
    () =>
      challenges.map((challenge) => ({
        challenge,
        score: scorePersonalChallenge(
          { ...data, personalChallenges: challenges } as Parameters<typeof scorePersonalChallenge>[0],
          challenge,
          today,
        ),
      })),
    [challenges, data, today],
  );
  const open = scored.filter(({ score }) => score.status === "scheduled" || score.status === "active" || score.status === "reached");
  const history = personalChallengeHistory(
    { habits, completions, dayProgress, personalChallenges: challenges } as Parameters<typeof personalChallengeHistory>[0],
    today,
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="grid min-w-0 gap-4">
      <GlassCard>
        <p className="text-xs uppercase tracking-[0.28em] text-[var(--color-text-muted)]">Personal</p>
        <h2 className="section-title mt-1 text-2xl text-white">Your challenges</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
          A short goal that follows habits you already track. It does not pay coins, experience, or mastery.
        </p>
      </GlassCard>
      <ChallengeForm habits={habits} today={today} onCreate={createChallenge} />
      <section className="grid gap-3" aria-label="Open personal challenges">
        {open.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">No open personal challenges.</p>
        ) : (
          open.map(({ challenge, score }) => (
            <ChallengeCard
              key={challenge.id}
              challenge={challenge}
              score={score}
              habits={habits}
              onRename={(name, description) =>
                updateChallenge(challenge.id, {
                  name,
                  description,
                  kind: challenge.kind,
                  habitIds: challenge.habitIds,
                  target: challenge.target,
                  unit: challenge.unit,
                  startDate: challenge.startDate,
                  endDate: challenge.endDate,
                  expectedRevision: challenge.revision,
                })
              }
              onCancel={() => cancelChallenge(challenge.id, challenge.revision)}
            />
          ))
        )}
      </section>
      <GlassCard>
        <h3 className="text-lg font-semibold text-white">History</h3>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">Finished and cancelled challenges will appear here.</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {history.map(({ challenge, score }) => (
              <li key={challenge.id} className="min-w-0 border-t border-white/10 pt-3 first:border-t-0 first:pt-0">
                <p className="break-words font-medium text-white">{challenge.name}</p>
                <p className="text-sm text-[var(--color-text-muted)]">
                  {KIND_LABELS[challenge.kind]} · {challenge.startDate} to {challenge.endDate} · {STATUS_LABELS[score.status]}
                </p>
                <p className="text-sm tabular-nums text-white">
                  {formatPersonalAmount(challenge.kind, score.progress, challenge.unit)} / {formatPersonalAmount(challenge.kind, challenge.target, challenge.unit)}
                </p>
                <p className="break-words text-sm text-[var(--color-text-muted)]">
                  {(challenge.habitLabels.length ? challenge.habitLabels : challenge.habitIds.map((id) => ({ id, title: id })))
                    .map((label) => label.title)
                    .join(", ")}
                </p>
                {personalChallengeRecognition(challenges, challenge).length ? (
                  <p className="text-sm text-[var(--color-text-muted)]">
                    {personalChallengeRecognition(challenges, challenge).join(" · ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}

function ChallengeForm({
  habits,
  today,
  onCreate,
}: {
  habits: { id: string; title: string; archivedAt?: string | null; trackingPeriods?: Parameters<typeof trackingForDate>[0]["trackingPeriods"] }[];
  today: string;
  onCreate: (draft: PersonalChallengeDraft) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<PersonalChallengeKind>("completion");
  const [habitIds, setHabitIds] = useState<string[]>([]);
  const [targetText, setTargetText] = useState("7");
  const [durationUnit, setDurationUnit] = useState<"minutes" | "hours">("hours");
  const [startMode, setStartMode] = useState<"today" | "tomorrow" | "custom">("today");
  const [customStart, setCustomStart] = useState(today);
  const [dayMode, setDayMode] = useState<"7" | "14" | "30" | "90" | "custom">("7");
  const [customDays, setCustomDays] = useState("7");
  const [templateKey, setTemplateKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const startDate = startMode === "today" ? today : startMode === "tomorrow" ? shiftDateKey(today, 1) : customStart;
  const days = dayMode === "custom" ? Number(customDays) : Number(dayMode);
  const endDate = challengeEndDate(startDate, Number.isInteger(days) ? days : 0);
  const activeHabits = habits.filter((habit) => {
    if (habit.archivedAt) {
      return false;
    }
    if (kind !== "quantity" && kind !== "counter" && kind !== "duration") {
      return true;
    }
    return trackingForDate(habit as Parameters<typeof trackingForDate>[0], startDate)?.kind === kind;
  });
  const selected = activeHabits.filter((habit) => habitIds.includes(habit.id));
  const measured = selected[0] ? trackingForDate(selected[0] as Parameters<typeof trackingForDate>[0], startDate) : null;

  function toggleHabit(id: string) {
    setHabitIds((current) => {
      if (current.includes(id)) {
        return current.filter((entry) => entry !== id);
      }
      if (kind !== "completion" && kind !== "group") {
        return [id];
      }
      return current.length >= 10 ? current : [...current, id];
    });
  }

  function applyTemplate(key: string) {
    const template = PERSONAL_CHALLENGE_TEMPLATES.find((entry) => entry.key === key);
    if (!template) {
      return;
    }
    setTemplateKey(template.key);
    setName(template.name);
    setKind(template.kind);
    setDayMode(String(template.days) as "7" | "14" | "30");
    setHabitIds([]);
    if (template.kind === "duration") {
      setTargetText("10");
      setDurationUnit("hours");
    } else if (template.kind === "quantity") {
      setTargetText("100");
    } else if (template.kind === "counter") {
      setTargetText("500");
    } else {
      setTargetText("7");
    }
  }

  const previewTarget = previewAmount(kind, targetText, durationUnit);
  const preview = endDate && previewTarget.ok
    ? personalChallengeDailyAverage({
        kind,
        target: previewTarget.value,
        unit: kind === "duration" ? "seconds" : measured?.unit ?? "",
        startDate,
        endDate,
      })
    : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!endDate) {
      setError("Choose a period from 1 to 90 days.");
      return;
    }
    const parsed = previewAmount(kind, targetText, durationUnit);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setPending(true);
    const result = await onCreate({
      name,
      description,
      kind,
      habitIds,
      target: parsed.value,
      unit: kind === "quantity" || kind === "counter" ? measured?.unit ?? "" : undefined,
      startDate,
      endDate,
      templateKey,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setName("");
    setDescription("");
    setHabitIds([]);
    setTemplateKey(null);
  }

  return (
    <GlassCard>
      <h3 className="text-lg font-semibold text-white">New challenge</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {PERSONAL_CHALLENGE_TEMPLATES.map((template) => (
          <button
            key={template.key}
            type="button"
            className="min-h-11 rounded-full border border-white/10 px-3 text-sm text-white hover:bg-white/5"
            onClick={() => applyTemplate(template.key)}
          >
            {template.name}
          </button>
        ))}
      </div>
      <form className="mt-4 grid gap-3" onSubmit={submit}>
        <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
          Name
          <input
            value={name}
            maxLength={80}
            required
            onChange={(event) => setName(event.target.value)}
            className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
          />
        </label>
        <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
          Type
          <select
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as PersonalChallengeKind);
              setHabitIds([]);
            }}
            className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
          >
            {(Object.keys(KIND_LABELS) as PersonalChallengeKind[]).map((entry) => (
              <option key={entry} value={entry}>
                {KIND_LABELS[entry]}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="grid gap-2">
          <legend className="text-sm text-[var(--color-text-muted)]">Habits</legend>
          {activeHabits.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">
              {kind === "quantity" || kind === "counter" || kind === "duration"
                ? "No habit uses this measurement yet. A template does not create one for you."
                : "Create a habit first. A template does not create one for you."}
            </p>
          ) : (
            activeHabits.map((habit) => (
              <label key={habit.id} className="flex min-h-11 items-center gap-2 text-sm text-white">
                <input
                  type="checkbox"
                  checked={habitIds.includes(habit.id)}
                  onChange={() => toggleHabit(habit.id)}
                />
                <span className="break-words">{habit.title}</span>
              </label>
            ))
          )}
        </fieldset>
        <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
          {kind === "consistency" ? "Percent of eligible days" : kind === "duration" ? "Duration" : "Target"}
          <input
            inputMode="decimal"
            value={targetText}
            onChange={(event) => setTargetText(event.target.value)}
            className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
          />
        </label>
        {kind === "duration" ? (
          <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
            Duration unit
            <select
              value={durationUnit}
              onChange={(event) => setDurationUnit(event.target.value as "minutes" | "hours")}
              className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
            </select>
          </label>
        ) : null}
        {kind === "quantity" || kind === "counter" ? (
          <p className="text-sm text-[var(--color-text-muted)]">
            Unit: {measured?.unit || "Choose a habit that uses this measurement."}
          </p>
        ) : null}
        {kind === "consistency" ? (
          <p className="text-sm text-[var(--color-text-muted)]">
            Success needs at least 5 eligible scheduled days. Paused, archived, unknown, and future days stay out. An unfinished today stays open.
          </p>
        ) : null}
        <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
          Starts
          <select
            value={startMode}
            onChange={(event) => setStartMode(event.target.value as "today" | "tomorrow" | "custom")}
            className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
          >
            <option value="today">Today</option>
            <option value="tomorrow">Tomorrow</option>
            <option value="custom">Another future date</option>
          </select>
        </label>
        {startMode === "custom" ? (
          <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
            Start date
            <input
              type="date"
              value={customStart}
              min={today}
              onChange={(event) => setCustomStart(event.target.value)}
              className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
            />
          </label>
        ) : null}
        <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
          Length
          <select
            value={dayMode}
            onChange={(event) => setDayMode(event.target.value as "7" | "14" | "30" | "90" | "custom")}
            className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
          >
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        {dayMode === "custom" ? (
          <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
            Days
            <input
              inputMode="numeric"
              value={customDays}
              onChange={(event) => setCustomDays(event.target.value)}
              className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white"
            />
          </label>
        ) : null}
        <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
          Description
          <textarea
            value={description}
            maxLength={300}
            onChange={(event) => setDescription(event.target.value)}
            className="min-h-24 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-white"
          />
        </label>
        <div className="rounded-xl bg-white/5 p-3 text-sm text-[var(--color-text-muted)]">
          <p className="text-white">
            {startDate} to {endDate ?? "—"}
          </p>
          <p>
            {previewTarget.ok
              ? formatPersonalAmount(kind, previewTarget.value, kind === "duration" ? "seconds" : measured?.unit ?? "")
              : previewTarget.error}
          </p>
          {preview ? <p>{preview}</p> : null}
          <p>Activity already recorded today can count. Earlier days do not.</p>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-red-200">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-full bg-white/10 px-4 text-sm text-white disabled:opacity-60"
        >
          {pending ? "Saving…" : "Create challenge"}
        </button>
      </form>
    </GlassCard>
  );
}

function ChallengeCard({
  challenge,
  score,
  habits,
  onRename,
  onCancel,
}: {
  challenge: PersonalChallenge;
  score: ReturnType<typeof scorePersonalChallenge>;
  habits: { id: string; title: string; archivedAt?: string | null }[];
  onRename: (name: string, description: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCancel: () => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(challenge.name);
  const [description, setDescription] = useState(challenge.description);
  const [error, setError] = useState<string | null>(null);
  const width = challenge.target > 0 ? Math.min(100, Math.round((score.progress / challenge.target) * 100)) : 0;
  const current = formatPersonalAmount(challenge.kind, score.progress, challenge.unit);
  const goal = formatPersonalAmount(challenge.kind, challenge.target, challenge.unit);
  const labels = challenge.habitLabels.length
    ? challenge.habitLabels
    : challenge.habitIds.map((id) => ({ id, title: habits.find((habit) => habit.id === id)?.title ?? id }));

  return (
    <GlassCard>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--color-text-muted)]">{KIND_LABELS[challenge.kind]}</p>
          <h3 className="break-words text-lg font-semibold text-white">{challenge.name}</h3>
        </div>
        <p className="shrink-0 text-sm text-white">{STATUS_LABELS[score.status]}</p>
      </div>
      <p className="mt-2 text-sm tabular-nums text-white">
        <span className="sr-only">Progress </span>
        {current} / {goal}
      </p>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={challenge.target}
        aria-valuenow={score.progress}
        aria-valuetext={`${current} of ${goal}. ${STATUS_LABELS[score.status]}.`}
        aria-label={challenge.name}
      >
        <div className="hq-fill-accent h-full" style={{ width: `${width}%` }} />
      </div>
      <p className="mt-2 text-sm text-[var(--color-text-muted)]">
        {challenge.startDate} to {challenge.endDate}
        {score.eligible !== null ? ` · ${score.eligible} eligible days` : ""}
      </p>
      <p className="break-words text-sm text-[var(--color-text-muted)]">
        {labels.map((label) => {
          const habit = habits.find((entry) => entry.id === label.id);
          return habit?.archivedAt ? `${label.title} (archived)` : label.title;
        }).join(", ")}
      </p>
      {score.notices.map((notice) => (
        <p key={notice} className="mt-1 text-sm text-[var(--color-text-muted)]">
          {notice}
        </p>
      ))}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-full px-3 text-sm text-white hover:bg-white/5" onClick={() => setOpen((value) => !value)}>
          {open ? "Hide details" : "Details"}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-full px-3 text-sm text-white hover:bg-white/5"
          onClick={() => void onCancel().then((result) => setError(result.ok ? null : result.error))}
        >
          Cancel challenge
        </button>
      </div>
      {open ? (
        <div className="mt-3 grid gap-3">
          {challenge.description ? <p className="break-words text-sm text-[var(--color-text-muted)]">{challenge.description}</p> : null}
          <p className="text-sm text-[var(--color-text-muted)]">
            {score.status === "scheduled"
              ? "The name and description can change. The goal, habits, and dates stay as created. Cancel it if you want a different goal."
              : score.status === "reached"
                ? "The target is met. A later correction can bring it back down until the last day. The goal itself stays locked."
                : "The goal, habits, and dates are locked. You can still change the name and description, or cancel it and create another. The final result is saved after the last day."}
          </p>
          {score.contributions.length ? (
            <ul className="grid gap-1 text-sm text-[var(--color-text-muted)]">
              {score.contributions.slice(0, 30).map((entry) => (
                <li key={`${entry.habitId}-${entry.date}-${entry.amount}`}>
                  {entry.date}: {formatPersonalAmount(challenge.kind, entry.amount, challenge.unit)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--color-text-muted)]">No contribution in this period yet.</p>
          )}
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void onRename(name, description).then((result) => setError(result.ok ? null : result.error));
            }}
          >
            <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
              Name
              <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white" />
            </label>
            <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
              Description
              <textarea value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} className="min-h-20 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-white" />
            </label>
            <button type="submit" className="min-h-11 rounded-full bg-white/10 px-4 text-sm text-white">
              Save name
            </button>
          </form>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-200">
          {error}
        </p>
      ) : null}
    </GlassCard>
  );
}

function previewAmount(
  kind: PersonalChallengeKind,
  text: string,
  durationUnit: "minutes" | "hours",
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (kind === "quantity") {
    if (!/^\d+(\.\d{1,3})?$/.test(trimmed)) {
      return { ok: false, error: "Use a quantity with up to 3 decimal places." };
    }
    const [whole, fraction = ""] = trimmed.split(".");
    const scaled = Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
    return scaled > 0 ? { ok: true, value: scaled } : { ok: false, error: "Enter a target above zero." };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: "Use a whole number." };
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return { ok: false, error: "Enter a target above zero." };
  }
  if (kind === "duration") {
    const seconds = durationUnit === "hours" ? value * 3600 : value * 60;
    return { ok: true, value: seconds };
  }
  return { ok: true, value };
}
