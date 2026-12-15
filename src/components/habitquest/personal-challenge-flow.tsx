"use client";

import { useState } from "react";
import { ConfirmDialog } from "~/components/habitquest/confirm-dialog";
import {
  PERSONAL_CHALLENGE_TEMPLATES,
  challengeEndDate,
  formatPersonalAmount,
  formatTrackedAmount,
  scheduledOpportunityCount,
  shiftDateKey,
  trackingForDate,
  validatePersonalChallengeDraft,
  type Habit,
  type PersonalChallenge,
  type PersonalChallengeDraft,
  type PersonalChallengeKind,
} from "@habitquest/shared";

type GoalCategory = "complete" | "measure" | "streak" | "consistency" | "group";
type Step = "goal" | "habits" | "plan" | "review";

const FIELD =
  "min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-base text-white outline-none focus-visible:border-cyan-200/70";

const GOALS: { id: GoalCategory; title: string; detail: string }[] = [
  { id: "complete", title: "Complete a habit", detail: "Finish it a set number of times." },
  { id: "measure", title: "Reach an activity goal", detail: "Pages, repetitions, or time from a habit you already measure." },
  { id: "streak", title: "Build a streak", detail: "A run of eligible scheduled finishes." },
  { id: "consistency", title: "Improve consistency", detail: "A percentage of scheduled days. At least 5 eligible days." },
  { id: "group", title: "Challenge several habits", detail: "One total across two or more habits." },
];

export function PersonalChallengeFlow({
  open,
  onClose,
  habits,
  today,
  challenge,
  preferTemplates = false,
  completions,
  dayProgress,
  personalChallenges,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  habits: Habit[];
  today: string;
  challenge: PersonalChallenge | null;
  preferTemplates?: boolean;
  completions: HabitQuestSlice["completions"];
  dayProgress: HabitQuestSlice["dayProgress"];
  personalChallenges: HabitQuestSlice["personalChallenges"];
  onSubmit: (draft: PersonalChallengeDraft) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const editing = challenge !== null;
  const sessionKey = !open ? "closed" : challenge ? `edit:${challenge.id}` : preferTemplates ? "new-templates" : "new";
  const [session, setSession] = useState("closed");
  const [step, setStep] = useState<Step>("goal");
  const [category, setCategory] = useState<GoalCategory>("complete");
  const [fullOnly, setFullOnly] = useState(false);
  const [habitIds, setHabitIds] = useState<string[]>([]);
  const [targetText, setTargetText] = useState("7");
  const [durationUnit, setDurationUnit] = useState<"minutes" | "hours">("hours");
  const [startMode, setStartMode] = useState<"today" | "tomorrow" | "custom">("today");
  const [customStart, setCustomStart] = useState(today);
  const [dayMode, setDayMode] = useState<"7" | "14" | "30" | "90" | "custom">("7");
  const [customDays, setCustomDays] = useState("7");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [nameDirty, setNameDirty] = useState(false);
  const [targetTouched, setTargetTouched] = useState(false);
  const [templateKey, setTemplateKey] = useState<string | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (session !== sessionKey) {
    setSession(sessionKey);
    setError(null);
    setPending(false);
    if (!open || !challenge) {
      setStep("goal");
      setCategory("complete");
      setFullOnly(false);
      setHabitIds([]);
      setTargetText("7");
      setDurationUnit("hours");
      setStartMode("today");
      setCustomStart(today);
      setDayMode("7");
      setCustomDays("7");
      setName("");
      setDescription("");
      setNameDirty(false);
      setTargetTouched(false);
      setTemplateKey(null);
      setShowTemplates(open && preferTemplates);
    } else {
      const linked = habits.filter((habit) => challenge.habitIds.includes(habit.id));
      setStep("review");
      setCategory(categoryFor(challenge.kind));
      setFullOnly(challenge.kind === "full-finish");
      setHabitIds(challenge.habitIds);
      setTargetText(targetTextFor(challenge));
      setDurationUnit(challenge.kind === "duration" && challenge.target % 3600 !== 0 ? "minutes" : "hours");
      setStartMode(challenge.startDate === today ? "today" : "custom");
      setCustomStart(challenge.startDate);
      setDayMode("custom");
      setCustomDays(String(inclusiveDays(challenge.startDate, challenge.endDate)));
      setName(challenge.name);
      setDescription(challenge.description);
      setNameDirty(challenge.name !== suggestName(challenge.kind, linked, challenge.target, challenge.unit));
      setTargetTouched(true);
      setTemplateKey(challenge.templateKey);
      setShowTemplates(false);
    }
  }

  const startDate = startMode === "today" ? today : startMode === "tomorrow" ? shiftDateKey(today, 1) : customStart;
  const days = dayMode === "custom" ? Number(customDays) : Number(dayMode);
  const endDate = challengeEndDate(startDate, Number.isInteger(days) ? days : 0);
  const kind = resolveKind(category, fullOnly, habits, habitIds, startDate);
  const activeHabits = habits.filter((habit) => !habit.archivedAt && habitFits(habit, category, startDate));
  const selected = activeHabits.filter((habit) => habitIds.includes(habit.id));
  const primary = selected[0] ?? null;
  const period = primary ? trackingForDate(primary, startDate) : null;
  const parsed = parseTarget(kind, targetText, durationUnit);
  const opportunities = !primary || !endDate || category === "group"
    ? null
    : scheduledOpportunityCount(primary, startDate, endDate);
  const suggestedName = parsed.ok ? suggestName(kind, selected, parsed.value, period?.unit ?? "") : "";
  const challengeName = nameDirty ? name : suggestedName;

  function chooseHabit(id: string) {
    setHabitIds((current) => {
      if (category !== "group") {
        return [id];
      }
      if (current.includes(id)) {
        return current.filter((entry) => entry !== id);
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
    setCategory(categoryFor(template.kind));
    setFullOnly(template.kind === "full-finish");
    setDayMode(String(template.days) as "7" | "14" | "30");
    setName(template.name);
    setNameDirty(true);
    setTargetTouched(true);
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
    setStep("habits");
    setShowTemplates(false);
  }

  function goPlan() {
    if (category === "group" && habitIds.length < 2) {
      setError("Choose at least two habits.");
      return;
    }
    if (habitIds.length < 1) {
      setError("Choose a habit.");
      return;
    }
    if (category === "measure" && kind !== "quantity" && kind !== "counter" && kind !== "duration") {
      setError("Choose a habit that tracks pages, repetitions, or time.");
      return;
    }
    setError(null);
    if (!editing && !targetTouched) {
      const suggestion = suggestTarget(kind, primary, days, opportunities);
      if (suggestion) {
        setTargetText(suggestion.text);
        if (suggestion.unit) {
          setDurationUnit(suggestion.unit);
        }
      }
    }
    setStep("plan");
  }

  async function begin() {
    if (!endDate || !parsed.ok) {
      setError(!parsed.ok ? parsed.error : "Choose a period from 1 to 90 days.");
      setStep("plan");
      return;
    }
    const draft: PersonalChallengeDraft = {
      id: challenge?.id,
      name: challengeName,
      description,
      kind,
      habitIds,
      target: parsed.value,
      unit: kind === "quantity" || kind === "counter" ? period?.unit ?? "" : undefined,
      startDate,
      endDate,
      templateKey,
      expectedRevision: challenge?.revision,
    };
    const checked = validatePersonalChallengeDraft(
      {
        habits,
        completions,
        dayProgress,
        personalChallenges,
      } as Parameters<typeof validatePersonalChallengeDraft>[0],
      draft,
      today,
      challenge,
    );
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setPending(true);
    const result = await onSubmit(draft);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
  }

  const unit = period?.unit ?? "";
  const reading = isReadingGoal(primary, unit);
  const presets = targetPresets(kind, period, durationUnit, unit);
  const pace = endDate && parsed.ok
    ? paceSummary({
        kind,
        display: displayAmount(kind, parsed.value, durationUnit),
        days,
        unit: kind === "duration" ? durationUnit : unit,
        period,
        reading,
        daily: primary?.recurrence === "daily",
      })
    : null;
  const opportunityTotal = category === "group"
    ? selected.reduce((sum, habit) => sum + (endDate ? scheduledOpportunityCount(habit, startDate, endDate) : 0), 0)
    : opportunities;
  const titles: Record<Step, string> = {
    goal: editing ? "Change the goal" : "Choose your goal",
    habits: category === "group" ? "Choose your habits" : "Choose your habit",
    plan: planTitle(kind, reading, unit),
    review: editing ? "Review changes" : "Ready for your adventure?",
  };
  const question = targetQuestion(kind, reading, unit);

  function writeTarget(next: string) {
    setTargetTouched(true);
    setTargetText(next);
    setError(null);
  }

  function switchDurationUnit(next: "minutes" | "hours") {
    if (next === durationUnit) {
      return;
    }
    if (parsed.ok && kind === "duration") {
      const minutes = parsed.value / 60;
      const shown = next === "hours" ? Math.max(1, Math.round(minutes / 60)) : Math.max(1, Math.round(minutes));
      setTargetText(String(shown));
    }
    setDurationUnit(next);
  }

  return (
    <ConfirmDialog open={open} title={titles[step]} onClose={onClose}>
      <div className="mt-3 grid w-full min-w-0 gap-3">
        <StepMeter step={step} />
        <div className="grid max-h-[58vh] gap-4 overflow-y-auto pr-1">
        {step === "goal" ? (
          <div className="grid gap-2">
            {GOALS.map((goal) => (
              <button
                key={goal.id}
                type="button"
                aria-pressed={category === goal.id}
                onClick={() => {
                  setCategory(goal.id);
                  setHabitIds([]);
                  setTemplateKey(null);
                  setStep("habits");
                }}
                className="min-h-11 rounded-2xl border border-white/10 px-4 py-3 text-left hover:bg-white/5 focus-visible:border-cyan-200/70"
              >
                <span className="block text-sm font-medium text-white">{goal.title}</span>
                <span className="mt-1 block text-sm text-[var(--color-text-muted)]">{goal.detail}</span>
              </button>
            ))}
            <button
              type="button"
              className="min-h-11 text-left text-sm text-cyan-100 underline-offset-2 hover:underline"
              onClick={() => setShowTemplates((value) => !value)}
            >
              {showTemplates ? "Hide templates" : "Start from a template"}
            </button>
            {showTemplates ? (
              <ul className="grid gap-2">
                {PERSONAL_CHALLENGE_TEMPLATES.map((template) => (
                  <li key={template.key}>
                    <button
                      type="button"
                      onClick={() => applyTemplate(template.key)}
                      className="min-h-11 w-full rounded-2xl border border-white/10 px-4 py-3 text-left hover:bg-white/5"
                    >
                      <span className="block text-sm font-medium text-white">{template.name}</span>
                      <span className="mt-1 block text-sm text-[var(--color-text-muted)]">{templateBlurb(template.kind)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {step === "habits" ? (
          <fieldset className="grid gap-2">
            <legend className="text-sm text-[var(--color-text-muted)]">
              {category === "group" ? "Choose 2 to 10 habits." : "Choose one habit. The card shows its schedule and current target."}
            </legend>
            {category === "complete" ? (
              <div className="mb-1 flex flex-wrap gap-2">
                <button type="button" aria-pressed={!fullOnly} className={chip(!fullOnly)} onClick={() => setFullOnly(false)}>
                  Every finish
                </button>
                <button type="button" aria-pressed={fullOnly} className={chip(fullOnly)} onClick={() => setFullOnly(true)}>
                  Full finishes only
                </button>
              </div>
            ) : null}
            {activeHabits.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">
                {category === "measure"
                  ? "None of your habits track an amount yet. A template will not create one."
                  : "Create a habit first. A template will not create one."}
              </p>
            ) : (
              activeHabits.map((habit) => {
                const tracking = trackingForDate(habit, startDate);
                const checked = habitIds.includes(habit.id);
                return (
                  <label key={habit.id} className={cardClass(checked)}>
                    <input
                      type={category === "group" ? "checkbox" : "radio"}
                      name="personal-challenge-habit"
                      className="mt-1 h-4 w-4 shrink-0 accent-violet-300"
                      checked={checked}
                      onChange={() => chooseHabit(habit.id)}
                    />
                    <HabitGlyph habit={habit} kind={kind} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-medium text-white">
                        {habit.title}
                        {habit.pausedAt ? " · Paused" : ""}
                      </span>
                      <span className="mt-1 block break-words text-sm text-[var(--color-text-muted)]">{habitContext(habit, tracking)}</span>
                    </span>
                    {checked ? <SelectedMark /> : null}
                  </label>
                );
              })
            )}
          </fieldset>
        ) : null}

        {step === "plan" ? (
          <div className="grid gap-4">
            <p className="text-sm text-[var(--color-text-muted)]">Decide how much you want to accomplish.</p>
            {category === "group" ? (
              <div className={cardClass(true)}>
                <HabitGlyph habit={null} kind={kind} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-white">{selected.length} habits selected</span>
                  <span className="mt-1 block break-words text-sm text-[var(--color-text-muted)]">{selected.map((habit) => habit.title).join(", ")}</span>
                </span>
                <SelectedMark />
              </div>
            ) : primary ? (
              <div className={cardClass(true)}>
                <HabitGlyph habit={primary} kind={kind} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium text-white">{primary.title}</span>
                  <span className="mt-1 block text-sm text-[var(--color-text-muted)]">{habitContext(primary, period)}</span>
                </span>
                <SelectedMark />
              </div>
            ) : null}
            <div className="grid gap-2">
              <p id="challenge-target-question" className="text-sm text-white">{question}</p>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Decrease target" className="min-h-11 min-w-11 rounded-2xl border border-white/10 text-lg text-white hover:bg-white/5" onClick={() => writeTarget(stepTargetText(kind, targetText, durationUnit, -1))}>−</button>
                <div className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-black/20 px-3">
                  <input
                    aria-labelledby="challenge-target-question"
                    inputMode={kind === "quantity" ? "decimal" : "numeric"}
                    value={targetText}
                    onChange={(event) => writeTarget(event.target.value)}
                    className="min-h-11 w-16 bg-transparent text-center text-2xl text-white outline-none"
                  />
                  <span className="truncate text-sm text-[var(--color-text-muted)]">{unitLabel(kind, durationUnit, unit)}</span>
                </div>
                <button type="button" aria-label="Increase target" className="min-h-11 min-w-11 rounded-2xl border border-white/10 text-lg text-white hover:bg-white/5" onClick={() => writeTarget(stepTargetText(kind, targetText, durationUnit, 1))}>+</button>
              </div>
              {error ? <p role="alert" className="text-sm text-red-200">{error}</p> : null}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Suggested targets">
                {presets.map((preset) => (
                  <button key={preset.value} type="button" aria-pressed={targetText === preset.value} className={chip(targetText === preset.value)} onClick={() => writeTarget(preset.value)}>
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            {kind === "duration" ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Time unit">
                <button type="button" aria-pressed={durationUnit === "minutes"} className={chip(durationUnit === "minutes")} onClick={() => switchDurationUnit("minutes")}>Minutes</button>
                <button type="button" aria-pressed={durationUnit === "hours"} className={chip(durationUnit === "hours")} onClick={() => switchDurationUnit("hours")}>Hours</button>
              </div>
            ) : null}
            {kind === "completion" ? <p className="text-sm text-[var(--color-text-muted)]">Every finish counts, including a smaller minimum finish.</p> : null}
            {kind === "full-finish" ? <p className="text-sm text-[var(--color-text-muted)]">Only a full finish counts. A minimum finish does not.</p> : null}
            {kind === "consistency" ? (
              <p className="text-sm text-[var(--color-text-muted)]">Success needs at least 5 eligible occurrences. Rest days and unscheduled days stay out.</p>
            ) : null}
            {kind === "streak" ? (
              <p className="text-sm text-[var(--color-text-muted)]">Success uses your best run of eligible finishes. A scheduled rest day stays out of the run. A missed scheduled occurrence ends it.</p>
            ) : null}
            <div className="grid gap-2">
              <p className="text-sm text-white">How long is your challenge?</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="How long is your challenge?">
                {LENGTHS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={dayMode === id} className={choiceCard(dayMode === id)} onClick={() => setDayMode(id)}>
                    {label}
                  </button>
                ))}
              </div>
              {dayMode === "custom" ? (
                <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
                  Days
                  <input className={FIELD} inputMode="numeric" value={customDays} onChange={(event) => setCustomDays(event.target.value)} />
                </label>
              ) : null}
            </div>
            <div className="grid gap-2">
              <p className="text-sm text-white">When do you want to start?</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="When do you want to start?">
                <button type="button" aria-pressed={startMode === "today"} className={chip(startMode === "today")} onClick={() => setStartMode("today")}>Today</button>
                <button type="button" aria-pressed={startMode === "tomorrow"} className={chip(startMode === "tomorrow")} onClick={() => setStartMode("tomorrow")}>Tomorrow</button>
                <button type="button" aria-pressed={startMode === "custom"} className={chip(startMode === "custom")} onClick={() => setStartMode("custom")}>Pick a date</button>
              </div>
              {startMode === "custom" ? (
                <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
                  Start date
                  <input className={FIELD} type="date" min={today} value={customStart} onChange={(event) => setCustomStart(event.target.value)} />
                </label>
              ) : null}
            </div>
            {pace ? (
              <div className="rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-[var(--color-text-muted)]">
                <p className="text-white">Your suggested pace</p>
                <p className="mt-1">{pace.headline}</p>
                <p>{pace.rate}</p>
                {pace.comparison ? <p className="mt-1">{pace.comparison}</p> : null}
                <p className="mt-1">This is a suggested average, not a new daily requirement.</p>
              </div>
            ) : null}
            {opportunityTotal !== null && parsed.ok && countsFinishes(kind) && parsed.value > opportunityTotal ? (
              <p className="text-sm text-[var(--color-text-muted)]">
                This schedule has about {opportunityTotal} eligible {opportunityTotal === 1 ? "chance" : "chances"} in this period. You can still set a higher target.
              </p>
            ) : null}
          </div>
        ) : null}

        {step === "review" && endDate && parsed.ok ? (
          <div className="grid gap-3 text-sm text-[var(--color-text-muted)]">
            <div className="grid gap-3 rounded-2xl border border-violet-300/40 bg-violet-400/10 p-3">
              <div className="flex items-start gap-3">
                <HabitGlyph habit={primary} kind={kind} />
                <div className="min-w-0 flex-1">
                  <label className="grid gap-1 text-sm text-[var(--color-text-muted)]">
                    Challenge name
                    <input className={FIELD} maxLength={80} value={challengeName} onChange={(event) => { setNameDirty(true); setName(event.target.value); }} />
                  </label>
                </div>
              </div>
              <p className="text-white">{goalSentence(kind, parsed.value, period?.unit ?? "", selected.map((habit) => habit.title))}</p>
              <p>Target: {targetPhrase(kind, displayAmount(kind, parsed.value, durationUnit), kind === "duration" ? durationUnit : unit)}</p>
              <p>Duration: {lengthLabel(dayMode, customDays)}</p>
            </div>
            <p className="break-words">Habits: {selected.map((habit) => habit.title).join(", ") || "None selected"}</p>
            <p>Starts {startMode === "today" ? "today" : startMode === "tomorrow" ? "tomorrow" : friendlyDate(startDate)} · {friendlyDate(startDate)}</p>
            <p>Ends {friendlyDate(endDate)}</p>
            {pace ? <p>{pace.headline} {pace.rate}</p> : null}
            <p>{scoringNote(kind)}</p>
            <p>Activity you already record can count. Earlier days do not. This challenge does not change the ordinary habit target, and it does not pay coins, experience, or mastery.</p>
            <label className="grid gap-1">
              Description, optional
              <textarea className="min-h-20 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-base text-white outline-none focus-visible:border-violet-200/70" maxLength={300} value={description} onChange={(event) => setDescription(event.target.value)} />
            </label>
            {editing ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="min-h-11 rounded-full px-3 text-sm text-white hover:bg-white/5" onClick={() => setStep("goal")}>Change goal</button>
                <button type="button" className="min-h-11 rounded-full px-3 text-sm text-white hover:bg-white/5" onClick={() => setStep("habits")}>Change habits</button>
                <button type="button" className="min-h-11 rounded-full px-3 text-sm text-white hover:bg-white/5" onClick={() => setStep("plan")}>Change target</button>
              </div>
            ) : null}
          </div>
        ) : null}

        {error && step !== "plan" ? <p role="alert" className="text-sm text-red-200">{error}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {step !== "goal" ? (
            <button type="button" className="min-h-11 rounded-full px-4 text-sm text-white hover:bg-white/5" onClick={() => setStep(step === "review" ? "plan" : step === "plan" ? "habits" : "goal")}>
              {step === "review" && !editing ? "Edit challenge" : "Back"}
            </button>
          ) : null}
          {step === "habits" ? (
            <button type="button" className="min-h-11 rounded-full bg-white/15 px-4 text-sm text-white" onClick={goPlan}>Continue</button>
          ) : null}
          {step === "plan" ? (
            <button type="button" className="min-h-11 rounded-full bg-white/15 px-4 text-sm text-white" onClick={() => { if (!parsed.ok || !endDate) { setError(!parsed.ok ? parsed.error : "Choose a period from 1 to 90 days."); return; } setError(null); setStep("review"); }}>
              Review challenge
            </button>
          ) : null}
          {step === "review" ? (
            <button type="button" disabled={pending} className="min-h-11 rounded-full bg-white/15 px-4 text-sm text-white disabled:opacity-60" onClick={() => void begin()}>
              {pending ? "Saving…" : editing ? "Save changes" : "Begin challenge"}
            </button>
          ) : null}
        </div>
      </div>
    </ConfirmDialog>
  );
}

type HabitQuestSlice = {
  completions: Parameters<typeof validatePersonalChallengeDraft>[0]["completions"];
  dayProgress: Parameters<typeof validatePersonalChallengeDraft>[0]["dayProgress"];
  personalChallenges: Parameters<typeof validatePersonalChallengeDraft>[0]["personalChallenges"];
};

const LENGTHS = [
  ["7", "1 week"],
  ["14", "2 weeks"],
  ["30", "30 days"],
  ["90", "90 days"],
  ["custom", "Custom"],
] as const;

function StepMeter({ step }: { step: Step }) {
  const order: Step[] = ["goal", "habits", "plan", "review"];
  const index = Math.max(0, order.indexOf(step));
  return (
    <div>
      <p className="text-xs tracking-wide text-[var(--color-text-muted)]">Step {index + 1} of 4</p>
      <div className="mt-2 flex gap-1.5" aria-hidden="true">
        {order.map((item, itemIndex) => (
          <span key={item} className={itemIndex <= index ? "h-1 flex-1 rounded-full bg-violet-300" : "h-1 flex-1 rounded-full bg-white/10"} />
        ))}
      </div>
    </div>
  );
}

function chip(active: boolean) {
  return active
    ? "min-h-11 rounded-full border border-violet-300/70 bg-violet-400/15 px-3 text-sm text-white"
    : "min-h-11 rounded-full border border-white/10 px-3 text-sm text-[var(--color-text-muted)] hover:bg-white/5";
}

function choiceCard(active: boolean) {
  return active
    ? "min-h-11 rounded-2xl border border-violet-300/70 bg-violet-400/15 px-3 text-sm text-white"
    : "min-h-11 rounded-2xl border border-white/10 px-3 text-sm text-[var(--color-text-muted)] hover:bg-white/5";
}

function cardClass(active: boolean) {
  return active
    ? "flex min-h-11 w-full items-start gap-3 rounded-2xl border border-violet-300/70 bg-violet-400/10 px-3 py-3 text-left"
    : "flex min-h-11 w-full items-start gap-3 rounded-2xl border border-white/10 bg-black/20 px-3 py-3 text-left";
}

function SelectedMark() {
  return (
    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs text-violet-100">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path d="M3 8.5 6.2 12 13 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      Selected
    </span>
  );
}

function HabitGlyph({ habit, kind }: { habit: Habit | null; kind: PersonalChallengeKind }) {
  return (
    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-violet-300/30 bg-violet-400/10 text-violet-100">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <GlyphPath shape={glyphShape(habit, kind)} />
      </svg>
    </span>
  );
}

function GlyphPath({ shape }: { shape: string }) {
  if (shape === "book") {
    return (
      <>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </>
    );
  }
  if (shape === "box") {
    return <path d="M4 8h16v11H4zM4 8l8-4 8 4M12 4v15" />;
  }
  if (shape === "clock") {
    return <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />;
  }
  if (shape === "repeat") {
    return <path d="M7 7h9l-2-2M17 17H8l2 2M7 7v4M17 17v-4" />;
  }
  if (shape === "percent") {
    return <path d="M7 17 17 7M8 8.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />;
  }
  if (shape === "users") {
    return <path d="M8 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3.5 19a4.5 4.5 0 0 1 9 0M13 19a3.5 3.5 0 0 1 7 0" />;
  }
  if (shape === "flame") {
    return <path d="M12 3s4 4 4 8a4 4 0 0 1-8 0c0-1.5.8-2.8 1.5-3.5C9 11 10 12 10 13a2 2 0 0 0 4 0c0-3-2-6-2-10z" />;
  }
  return <path d="M5 12.5 9 17l10-11" />;
}

function glyphShape(habit: Habit | null, kind: PersonalChallengeKind) {
  const title = habit?.title.toLowerCase() ?? "";
  if (/read|book|page/.test(title)) return "book";
  if (kind === "quantity") return "box";
  if (kind === "duration" || /focus|study|meditat/.test(title)) return "clock";
  if (kind === "counter" || /strength|push|train|workout/.test(title)) return "repeat";
  if (kind === "consistency") return "percent";
  if (kind === "group") return "users";
  if (kind === "streak") return "flame";
  return "check";
}

function categoryFor(kind: PersonalChallengeKind): GoalCategory {
  if (kind === "quantity" || kind === "counter" || kind === "duration") return "measure";
  if (kind === "streak") return "streak";
  if (kind === "consistency") return "consistency";
  if (kind === "group") return "group";
  return "complete";
}

function resolveKind(category: GoalCategory, fullOnly: boolean, habits: Habit[], habitIds: string[], startDate: string): PersonalChallengeKind {
  if (category === "complete") return fullOnly ? "full-finish" : "completion";
  if (category === "streak") return "streak";
  if (category === "consistency") return "consistency";
  if (category === "group") return "group";
  const habit = habits.find((entry) => entry.id === habitIds[0]);
  const period = habit ? trackingForDate(habit, startDate) : null;
  if (period?.kind === "quantity" || period?.kind === "counter" || period?.kind === "duration") {
    return period.kind;
  }
  return "quantity";
}

function habitFits(habit: Habit, category: GoalCategory, startDate: string) {
  if (category !== "measure") return true;
  const period = trackingForDate(habit, startDate);
  return period?.kind === "quantity" || period?.kind === "counter" || period?.kind === "duration";
}

function scheduleLabel(habit: Habit) {
  if (habit.recurrence === "daily") return "Every day";
  if (habit.recurrence === "weekly") return "Weekly";
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const days = habit.customDays.map((day) => names[day]).filter(Boolean);
  return days.length ? days.join(", ") : "Selected days";
}

function templateBlurb(kind: PersonalChallengeKind) {
  if (kind === "quantity") return "Read a number of pages. You choose the habit and the total.";
  if (kind === "counter") return "Accumulate repetitions. You choose the habit and the total.";
  if (kind === "duration") return "Log hours of focus. You choose the habit.";
  if (kind === "full-finish") return "Count full finishes only.";
  if (kind === "group") return "One total across several habits.";
  return "Count every finish of one habit.";
}

function suggestName(kind: PersonalChallengeKind, habits: Habit[], target: number, unit: string) {
  const title = habits[0]?.title ?? "habit";
  const amount = formatPersonalAmount(kind, target, unit);
  const times = target === 1 ? "time" : "times";
  if (kind === "completion") return `Finish ${title} ${target} ${times}`;
  if (kind === "full-finish") return `${target} full ${target === 1 ? "finish" : "finishes"} of ${title}`;
  if (kind === "consistency") return `${target}% consistency for ${title}`;
  if (kind === "streak") return `${target} eligible finishes in a row`;
  if (kind === "group") return `${target} ${target === 1 ? "finish" : "finishes"} across ${habits.length} habits`;
  return `${amount} of ${title}`;
}

function suggestTarget(
  kind: PersonalChallengeKind,
  habit: Habit | null,
  days: number,
  opportunities: number | null,
): { text: string; unit?: "minutes" | "hours" } | null {
  const safeDays = Number.isInteger(days) && days > 0 ? days : 7;
  if (kind === "completion" || kind === "full-finish" || kind === "group") {
    const count = opportunities && opportunities > 0 ? Math.min(opportunities, safeDays) : Math.min(7, safeDays);
    return { text: String(Math.max(1, count)) };
  }
  if (kind === "streak") {
    const count = opportunities && opportunities > 0 ? Math.min(opportunities, safeDays, 14) : Math.min(7, safeDays);
    return { text: String(Math.max(1, count)) };
  }
  if (kind === "consistency") return { text: "80" };
  if (!habit) return null;
  const period = trackingForDate(habit, habit.createdAt.slice(0, 10));
  if (!period || period.kind === "simple") return null;
  const span = opportunities && opportunities > 0 ? opportunities : safeDays;
  const total = period.fullTarget * span;
  if (period.kind === "duration") {
    if (total >= 3600 && total % 3600 === 0) return { text: String(total / 3600), unit: "hours" };
    return { text: String(Math.max(1, Math.round(total / 60))), unit: "minutes" };
  }
  if (period.kind === "quantity") {
    const whole = Math.floor(total / 1000);
    const fraction = String(total % 1000).padStart(3, "0").replace(/0+$/, "");
    return { text: fraction ? `${whole}.${fraction}` : String(Math.max(1, whole)) };
  }
  return { text: String(Math.max(1, total)) };
}

function goalSentence(kind: PersonalChallengeKind, target: number, unit: string, titles: string[]) {
  const names = titles.join(", ") || "the selected habits";
  const amount = formatPersonalAmount(kind, target, unit);
  const times = target === 1 ? "time" : "times";
  const finishes = target === 1 ? "finish" : "finishes";
  if (kind === "completion") return `Finish ${names} ${target} ${times}.`;
  if (kind === "full-finish") return `Record ${target} full ${finishes} of ${names}.`;
  if (kind === "consistency") return `Reach ${target}% of scheduled days for ${names}.`;
  if (kind === "streak") return `Build a best run of ${target} eligible ${finishes} for ${names}.`;
  if (kind === "group") return `Finish ${target} ${times} across ${names}.`;
  return `Reach ${amount}.`;
}

function targetTextFor(challenge: PersonalChallenge) {
  if (challenge.kind === "quantity") {
    return formatTrackedAmount("quantity", challenge.target);
  }
  if (challenge.kind === "duration") {
    return String(challenge.target % 3600 === 0 ? challenge.target / 3600 : Math.max(1, Math.round(challenge.target / 60)));
  }
  return String(challenge.target);
}

function inclusiveDays(start: string, end: string) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 7;
  return Math.round((to - from) / 86400000) + 1;
}

function parseTarget(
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
    return { ok: true, value: durationUnit === "hours" ? value * 3600 : value * 60 };
  }
  return { ok: true, value };
}

function isReadingGoal(habit: Habit | null, unit: string) {
  return /read|book/i.test(habit?.title ?? "") || unit.toLowerCase() === "pages";
}

function planTitle(kind: PersonalChallengeKind, reading: boolean, unit: string) {
  if (reading) return "Set your reading goal";
  if (kind === "duration") return "Set your time goal";
  if (kind === "streak") return "Set your streak";
  if (kind === "consistency") return "Set your consistency";
  if (kind === "group") return "Set your shared goal";
  if (kind === "counter") return `Set your ${unit || "repetition"} goal`;
  if (kind === "quantity") return `Set your ${unit || "amount"} goal`;
  return "Set your finish goal";
}

function targetQuestion(kind: PersonalChallengeKind, reading: boolean, unit: string) {
  if (reading) return "How many pages do you want to read?";
  if (kind === "duration") return "How much time do you want to log?";
  if (kind === "streak") return "How many eligible finishes in a row?";
  if (kind === "consistency") return "What percentage do you want to reach?";
  if (kind === "group") return "How many finishes do you want across these habits?";
  if (kind === "full-finish") return "How many full finishes do you want?";
  if (kind === "counter") return `How many ${unit || "repetitions"} do you want to complete?`;
  if (kind === "quantity") return `How many ${unit || "units"} do you want to log?`;
  return "How many times do you want to finish?";
}

function unitLabel(kind: PersonalChallengeKind, durationUnit: "minutes" | "hours", unit: string) {
  if (kind === "consistency") return "%";
  if (kind === "duration") return durationUnit;
  if (kind === "streak") return "in a row";
  if (kind === "completion" || kind === "full-finish" || kind === "group") return "finishes";
  return unit || "units";
}

function habitContext(habit: Habit, period: ReturnType<typeof trackingForDate>) {
  const schedule = habit.recurrence === "daily" ? "Daily habit" : habit.recurrence === "weekly" ? "Weekly habit" : scheduleLabel(habit);
  if (!period || period.kind === "simple") {
    return `${schedule} · Check-off`;
  }
  const amount = formatTrackedAmount(period.kind, period.fullTarget);
  const cadence = habit.recurrence === "daily" ? "per day" : "per scheduled day";
  const measured = period.kind === "duration" ? amount : `${amount} ${period.unit}`.trim();
  return `${schedule} · ${measured} ${cadence}`.replace(/\s+/g, " ").trim();
}

function targetPresets(
  kind: PersonalChallengeKind,
  period: ReturnType<typeof trackingForDate>,
  durationUnit: "minutes" | "hours",
  unit: string,
) {
  if (kind === "consistency") {
    return [70, 80, 90, 100].map((value) => ({ value: String(value), label: `${value}%` }));
  }
  if (kind === "duration") {
    const values = durationUnit === "hours" ? [1, 2, 5, 10] : [15, 30, 60, 120];
    const word = durationUnit === "hours" ? "hour" : "minute";
    return values.map((value) => ({ value: String(value), label: `${value} ${value === 1 ? word : `${word}s`}` }));
  }
  if (kind === "streak" || kind === "completion" || kind === "full-finish") {
    return [3, 5, 7, 14].map((value) => ({ value: String(value), label: String(value) }));
  }
  if (kind === "group") {
    return [10, 20, 30, 50].map((value) => ({ value: String(value), label: String(value) }));
  }
  if (unit.toLowerCase() === "pages") {
    return [50, 100, 200, 500].map((value) => ({ value: String(value), label: `${value} pages` }));
  }
  const daily = dailyAmount(period, durationUnit);
  const seed = daily > 0 ? [3, 5, 10, 25].map((multiplier) => niceNumber(daily * multiplier)) : [10, 25, 50, 100];
  return [...new Set(seed)].slice(0, 4).map((value) => ({ value: String(value), label: unit ? `${value} ${unit}` : String(value) }));
}

function dailyAmount(period: ReturnType<typeof trackingForDate>, durationUnit: "minutes" | "hours") {
  if (!period || period.kind === "simple") return 1;
  if (period.kind === "quantity") return period.fullTarget / 1000;
  if (period.kind === "counter") return period.fullTarget;
  return durationUnit === "hours" ? period.fullTarget / 3600 : period.fullTarget / 60;
}

function niceNumber(value: number) {
  const steps = [1, 2, 3, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000];
  return steps.reduce((best, step) => Math.abs(step - value) < Math.abs(best - value) ? step : best, steps[0] ?? 1);
}

function displayAmount(kind: PersonalChallengeKind, stored: number, durationUnit: "minutes" | "hours") {
  if (kind === "quantity") return stored / 1000;
  if (kind === "duration") return durationUnit === "hours" ? stored / 3600 : stored / 60;
  return stored;
}

function stepTargetText(kind: PersonalChallengeKind, text: string, durationUnit: "minutes" | "hours", delta: number) {
  const parsed = parseTarget(kind, text, durationUnit);
  if (!parsed.ok) {
    return "1";
  }
  if (kind === "quantity") {
    const next = Math.max(0.001, Math.round((parsed.value / 1000 + delta) * 1000) / 1000);
    return trimNumber(next);
  }
  const next = parsed.value + (kind === "duration" ? delta * (durationUnit === "hours" ? 3600 : 60) : delta);
  if (kind === "consistency") {
    return String(Math.min(100, Math.max(1, next)));
  }
  if (kind === "duration") {
    const shown = durationUnit === "hours" ? next / 3600 : next / 60;
    return String(Math.max(1, shown));
  }
  return String(Math.max(1, next));
}

function trimNumber(value: number) {
  return String(Math.round(value * 1000) / 1000);
}

function paceSummary(input: {
  kind: PersonalChallengeKind;
  display: number;
  days: number;
  unit: string;
  period: ReturnType<typeof trackingForDate>;
  reading: boolean;
  daily: boolean;
}) {
  if (input.kind === "consistency" || input.kind === "streak" || !Number.isInteger(input.days) || input.days <= 0) {
    return null;
  }
  const phrase = targetPhrase(input.kind, input.display, input.unit);
  const headline = `${phrase} over ${input.days} ${input.days === 1 ? "day" : "days"}.`;
  const perDay = input.display / input.days;
  if (input.display < input.days) {
    return { headline, rate: `Spread across the ${input.days} days.`, comparison: null };
  }
  const shown = Number.isInteger(input.display) ? Math.ceil(perDay) : Math.ceil(perDay * 10) / 10;
  const rate = `${targetPhrase(input.kind, shown, input.unit)} per day.`;
  const usual = input.kind === "group" ? null : usualAmount(input.period, input.unit);
  const cadence = input.daily ? "a day" : "a scheduled day";
  const usualLabel = usual === null
    ? ""
    : input.unit
      ? `${trimNumber(usual)} ${input.unit}`
      : `${trimNumber(usual)} ${usual === 1 ? "finish" : "finishes"}`;
  const comparison = usual === null
    ? null
    : shown <= usual + 0.001
      ? input.reading ? "Your usual reading target is enough." : "Your usual target is enough."
      : `This is above your usual target of ${usualLabel} ${cadence}.`;
  return { headline, rate, comparison };
}

function usualAmount(period: ReturnType<typeof trackingForDate>, unit: string) {
  if (!period || period.kind === "simple") return 1;
  if (period.kind === "quantity") return period.fullTarget / 1000;
  if (period.kind === "counter") return period.fullTarget;
  if (unit === "hours") return period.fullTarget / 3600;
  if (unit === "minutes") return period.fullTarget / 60;
  return null;
}

function targetPhrase(kind: PersonalChallengeKind, amount: number, unit: string) {
  const shown = trimNumber(amount);
  if (kind === "consistency") return `${shown}%`;
  if (kind === "streak") return `${shown} eligible ${amount === 1 ? "finish" : "finishes"}`;
  if (kind === "completion" || kind === "full-finish" || kind === "group") {
    return `${shown} ${amount === 1 ? "finish" : "finishes"}`;
  }
  return `${shown} ${unit}`.trim();
}

function lengthLabel(dayMode: "7" | "14" | "30" | "90" | "custom", customDays: string) {
  if (dayMode === "7") return "1 week";
  if (dayMode === "14") return "2 weeks";
  if (dayMode === "30") return "30 days";
  if (dayMode === "90") return "90 days";
  return `${customDays || "custom"} days`;
}

function friendlyDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  if (!year || !month || !day || !months[month - 1]) return dateKey;
  return `${months[month - 1]} ${day}, ${year}`;
}

function scoringNote(kind: PersonalChallengeKind) {
  if (kind === "full-finish") return "Only a full finish counts toward this goal.";
  if (kind === "completion" || kind === "group") return "Every recorded finish counts toward this goal.";
  if (kind === "streak") return "The best eligible run counts. Rest days stay out, and a missed scheduled occurrence ends the run.";
  if (kind === "consistency") return "The result is the share of eligible occurrences you finish. At least 5 are required.";
  return "The total uses the unit this habit already tracks.";
}

function countsFinishes(kind: PersonalChallengeKind) {
  return kind === "completion" || kind === "full-finish" || kind === "streak" || kind === "group";
}
