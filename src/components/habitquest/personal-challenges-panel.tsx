"use client";

import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "~/components/habitquest/confirm-dialog";
import { GlassCard } from "~/components/habitquest/glass-card";
import { PersonalChallengeFlow } from "~/components/habitquest/personal-challenge-flow";
import {
  PERSONAL_CHALLENGE_LIMITS,
  formatPersonalAmount,
  inclusiveDateSpan,
  personalChallengeHistory,
  personalChallengePace,
  personalChallengeRecognition,
  scorePersonalChallenge,
  shiftDateKey,
  type PersonalChallenge,
  type PersonalChallengeKind,
  type PersonalChallengeScore,
} from "@habitquest/shared";
import { getTodayDateKey } from "~/lib/habitquest/utils";
import { useHabitQuestStore } from "~/store/habitquest-store";

const STATUS_LABELS = {
  scheduled: "Scheduled",
  active: "In progress",
  reached: "Goal reached",
  completed: "Completed",
  expired: "Ended below target",
  cancelled: "Cancelled",
} as const;

type Board = "now" | "upcoming" | "history";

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
  const [board, setBoard] = useState<Board>("now");
  const [creating, setCreating] = useState(false);
  const [templatesFirst, setTemplatesFirst] = useState(false);
  const [editing, setEditing] = useState<PersonalChallenge | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const data = useMemo(
    () => ({ habits, completions, dayProgress, personalChallenges: challenges }),
    [habits, completions, dayProgress, challenges],
  );
  const scored = useMemo(
    () =>
      challenges.map((challenge) => ({
        challenge,
        score: scorePersonalChallenge(data as Parameters<typeof scorePersonalChallenge>[0], challenge, today),
      })),
    [challenges, data, today],
  );
  const now = scored.filter(({ score }) => score.status === "active" || score.status === "reached");
  const upcoming = scored.filter(({ score }) => score.status === "scheduled");
  const history = personalChallengeHistory(data as Parameters<typeof personalChallengeHistory>[0], today);
  const openCount = now.length + upcoming.length;
  const slotsFull = openCount >= PERSONAL_CHALLENGE_LIMITS.maxOpen;
  const detail = scored.find((entry) => entry.challenge.id === detailId) ?? null;

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function openCreate(fromTemplate: boolean) {
    if (slotsFull) {
      return;
    }
    setTemplatesFirst(fromTemplate);
    setEditing(null);
    setCreating(true);
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Goals</p>
          <h1 className="section-title mt-0.5 text-[1.4rem] leading-tight text-white sm:text-3xl">Personal challenges</h1>
          <p className="mt-1 text-[13px] leading-5 text-[var(--color-text-muted)] sm:text-sm">{openCount} of 5 challenge slots in use. These goals pay no coins or experience.</p>
        </div>
        <button
          type="button"
          disabled={slotsFull}
          onClick={() => openCreate(false)}
          className="hq-btn-accent min-h-11 rounded-[0.75rem] px-3 text-sm font-semibold disabled:opacity-50"
        >
          Create a challenge
        </button>
      </div>
      {slotsFull ? (
        <p className="text-sm text-[var(--color-text-muted)]">
          All 5 slots are in use, including scheduled and reached challenges. Finish or cancel one before starting another.
        </p>
      ) : null}

      {challenges.length === 0 ? (
        <GlassCard>
          <h3 className="text-[15px] font-semibold text-white">Your next adventure starts here.</h3>
          <p className="mt-1.5 max-w-xl text-[13px] leading-5 text-[var(--color-text-muted)]">
            Create a personal challenge from habits you already track. Set a goal, follow your progress, and keep the result when you are done.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="hq-btn-accent min-h-11 rounded-[0.75rem] px-3 text-sm font-semibold" onClick={() => openCreate(false)}>
              Create a challenge
            </button>
            <button type="button" className="hq-btn-quiet min-h-11 rounded-[0.75rem] px-3 text-sm" onClick={() => openCreate(true)}>
              Explore templates
            </button>
          </div>
        </GlassCard>
      ) : (
        <>
          <div role="tablist" aria-label="Challenge lists" className="flex flex-wrap gap-2">
            {(
              [
                ["now", "Now"],
                ["upcoming", "Upcoming"],
                ["history", "History"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={board === id}
                className={board === id ? "min-h-11 rounded-full bg-white/10 px-4 text-sm text-white" : "min-h-11 rounded-full px-4 text-sm text-[var(--color-text-muted)] hover:bg-white/5"}
                onClick={() => setBoard(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {board === "now" ? (
            now.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">Nothing is underway. Start a challenge, or check Upcoming.</p>
            ) : (
              <div className="grid gap-3">
                {now.map((entry) => (
                  <ChallengeCard key={entry.challenge.id} {...entry} today={today} onOpen={() => { setConfirmCancel(false); setDetailId(entry.challenge.id); }} />
                ))}
              </div>
            )
          ) : null}
          {board === "upcoming" ? (
            upcoming.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">Nothing is waiting to start. A new challenge can begin tomorrow.</p>
            ) : (
              <div className="grid gap-3">
                {upcoming.map((entry) => (
                  <ChallengeCard key={entry.challenge.id} {...entry} today={today} onOpen={() => { setConfirmCancel(false); setDetailId(entry.challenge.id); }} />
                ))}
              </div>
            )
          ) : null}
          {board === "history" ? (
            <HistoryList
              history={history}
              challenges={challenges}
              onOpen={(id) => {
                setConfirmCancel(false);
                setDetailId(id);
              }}
            />
          ) : null}
        </>
      )}

      <PersonalChallengeFlow
        open={creating || editing !== null}
        onClose={() => {
          setCreating(false);
          setEditing(null);
          setTemplatesFirst(false);
        }}
        habits={habits}
        today={today}
        challenge={editing}
        preferTemplates={templatesFirst}
        completions={completions}
        dayProgress={dayProgress}
        personalChallenges={challenges}
        onSubmit={(draft) => (editing ? updateChallenge(editing.id, draft) : createChallenge(draft))}
      />
      <ConfirmDialog
        open={detail !== null}
        title={detail?.challenge.name ?? "Challenge"}
        onClose={() => {
          setDetailId(null);
          setConfirmCancel(false);
          setActionError(null);
        }}
      >
        {detail && confirmCancel ? (
          <div className="mt-3 grid gap-3">
            <p className="text-sm leading-6 text-[var(--color-text-muted)]">
              This challenge will stop here and stay in your history. The habits you already logged stay as they are, including any coins or experience they earned on their own.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="min-h-11 rounded-full px-4 text-sm text-white hover:bg-white/5" onClick={() => setConfirmCancel(false)}>
                Keep it
              </button>
              <button
                type="button"
                disabled={busy}
                className="min-h-11 rounded-full bg-white/10 px-4 text-sm text-white disabled:opacity-60"
                onClick={() => {
                  setBusy(true);
                  void cancelChallenge(detail.challenge.id, detail.challenge.revision).then((result) => {
                    setBusy(false);
                    if (!result.ok) {
                      setActionError(result.error);
                      return;
                    }
                    setDetailId(null);
                    setConfirmCancel(false);
                    setBoard("history");
                  });
                }}
              >
                {busy ? "Cancelling…" : "Cancel challenge"}
              </button>
            </div>
          </div>
        ) : detail ? (
          <ChallengeDetail
            challenge={detail.challenge}
            score={detail.score}
            today={today}
            habits={habits}
            challenges={challenges}
            busy={busy}
            error={actionError}
            onRename={(name, description) => {
              setBusy(true);
              return updateChallenge(detail.challenge.id, {
                name,
                description,
                kind: detail.challenge.kind,
                habitIds: detail.challenge.habitIds,
                target: detail.challenge.target,
                unit: detail.challenge.unit,
                startDate: detail.challenge.startDate,
                endDate: detail.challenge.endDate,
                expectedRevision: detail.challenge.revision,
              }).then((result) => {
                setBusy(false);
                setActionError(result.ok ? null : result.error);
                return result;
              });
            }}
            onEdit={() => {
              setEditing(detail.challenge);
              setDetailId(null);
            }}
            onAskCancel={() => setConfirmCancel(true)}
          />
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

function ChallengeCard({
  challenge,
  score,
  today,
  onOpen,
}: {
  challenge: PersonalChallenge;
  score: PersonalChallengeScore;
  today: string;
  onOpen: () => void;
}) {
  const width = challenge.target > 0 ? Math.min(100, Math.round((score.progress / challenge.target) * 100)) : 0;
  const current = formatPersonalAmount(challenge.kind, score.progress, challenge.unit);
  const goal = formatPersonalAmount(challenge.kind, challenge.target, challenge.unit);
  const celebrate = useReachedOnce(challenge.id, score.status === "reached");
  const markers = score.target > 0 && score.target <= 12 && (challenge.kind === "completion" || challenge.kind === "full-finish" || challenge.kind === "group" || challenge.kind === "streak");

  return (
    <GlassCard>
      <div className="flex items-start gap-3">
        <ChallengeMark kind={challenge.kind} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="break-words text-lg font-semibold text-white">{challenge.name}</h3>
            <span className={statusClass(score.status)}>{STATUS_LABELS[score.status]}</span>
          </div>
          <p className="mt-1 break-words text-sm text-[var(--color-text-muted)]">{objective(challenge)}</p>
        </div>
      </div>
      {score.status === "reached" ? (
        <motion.p
          className="mt-3 text-sm text-white"
          initial={celebrate ? { opacity: 0, y: 4 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
        >
          Goal reached. Your final result is recorded when the challenge ends.
          {challenge.kind === "consistency" ? " Later eligible days can still change this percentage." : ""}
        </motion.p>
      ) : null}
      <p className="mt-3 text-base font-semibold tabular-nums text-white">
        <span className="sr-only">Progress </span>
        {progressLine(challenge, score, current, goal)}
      </p>
      {markers ? (
        <div className="mt-2 flex flex-wrap gap-1" aria-hidden="true">
          {Array.from({ length: score.target }, (_, index) => (
            <span key={index} className={index < Math.min(score.progress, score.target) ? "hq-fill-accent h-2.5 w-2.5 rounded-full" : "h-2.5 w-2.5 rounded-full bg-white/15"} />
          ))}
        </div>
      ) : (
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={challenge.target}
          aria-valuenow={Math.max(0, score.progress)}
          aria-valuetext={`${progressLine(challenge, score, current, goal)}. ${STATUS_LABELS[score.status]}.`}
          aria-label={challenge.name}
        >
          <div className="hq-fill-accent h-full" style={{ width: `${width}%` }} />
        </div>
      )}
      <Guidance challenge={challenge} score={score} today={today} showTime />
      <button type="button" className="mt-3 min-h-11 rounded-full px-3 text-sm text-white hover:bg-white/5" onClick={onOpen}>
        Details
      </button>
    </GlassCard>
  );
}

function Guidance({
  challenge,
  score,
  today,
  showTime = false,
}: {
  challenge: PersonalChallenge;
  score: PersonalChallengeScore;
  today: string;
  showTime?: boolean;
}) {
  const pace = personalChallengePace(challenge, score.progress, today);
  const remaining = Math.max(0, challenge.target - score.progress);
  const showRemaining = remaining > 0 && score.status === "active" && challenge.kind !== "consistency" && challenge.kind !== "streak";
  const showPace = Boolean(pace) && score.status === "active";
  const when = timeFact(challenge, today);
  const paceCopy = pace ? splitPace(pace) : null;
  const counted = challenge.kind === "consistency" && score.eligible !== null
    ? `${score.contributions.length} of ${score.eligible} eligible occurrences completed. Target ${challenge.target}%.${score.eligible < 5 ? " More eligible days are needed before this can succeed." : ""}`
    : challenge.kind === "streak"
      ? `Best run ${score.progress} of ${challenge.target}. Current run ${score.currentRun ?? 0}. Rest days stay out of the run.`
      : null;

  return (
    <div className="mt-3 grid gap-3">
      {showTime || showRemaining ? (
        <div className={showTime && showRemaining ? "grid grid-cols-2 gap-2" : "grid gap-2"}>
          {showTime ? <Fact label={when.label} value={when.value} /> : null}
          {showRemaining ? (
            <Fact label="Remaining" value={formatPersonalAmount(challenge.kind, remaining, challenge.unit)} />
          ) : null}
        </div>
      ) : null}
      {score.notices.length ? (
        <div className="rounded-[0.75rem] border border-amber-300/30 px-3 py-2 text-sm text-amber-100" role="status">
          {score.notices.map((notice) => (
            <p key={notice}>{notice}</p>
          ))}
        </div>
      ) : null}
      {counted ? (
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--color-text-muted)]">How this is counted</p>
          <p className="mt-1 text-sm leading-5 text-[var(--color-text-muted)]">{counted}</p>
        </div>
      ) : null}
      {showPace && paceCopy ? (
        <div className="rounded-[0.75rem] border border-[color-mix(in_srgb,var(--color-cyan)_28%,transparent)] bg-[color-mix(in_srgb,var(--color-cyan)_8%,transparent)] px-3 py-2">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--color-cyan)]">Suggested pace</p>
          <p className="mt-1 text-sm text-white">{paceCopy.rate}</p>
          {paceCopy.note ? <p className="mt-1 text-[12px] leading-4 text-[var(--color-text-muted)]">{paceCopy.note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-[0.75rem] border border-white/10 bg-black/15 px-3 py-2">
      <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--color-text-muted)]">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold text-white">{value}</p>
    </div>
  );
}

function statusClass(status: PersonalChallengeScore["status"]) {
  if (status === "reached" || status === "completed") {
    return "hq-status-ready shrink-0";
  }
  if (status === "expired" || status === "cancelled") {
    return "hq-status-locked shrink-0";
  }
  if (status === "scheduled") {
    return "shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]";
  }
  return "hq-chip-accent shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide";
}

function timeFact(challenge: PersonalChallenge, today: string) {
  const line = timeLine(challenge, today);
  if (today < challenge.startDate) {
    return { label: "Starts", value: line.replace(/^Starts /, "") };
  }
  if (today > challenge.endDate) {
    return { label: "Dates", value: line };
  }
  if (today === challenge.endDate) {
    return { label: "Ends", value: "Today" };
  }
  return { label: "Time left", value: line };
}

function splitPace(pace: string) {
  const note = "This does not change the habit target.";
  if (pace.endsWith(note)) {
    return { rate: pace.slice(0, -note.length).trim(), note };
  }
  return { rate: pace, note: null };
}

function ChallengeDetail({
  challenge,
  score,
  today,
  habits,
  challenges,
  busy,
  error,
  onRename,
  onEdit,
  onAskCancel,
}: {
  challenge: PersonalChallenge;
  score: PersonalChallengeScore;
  today: string;
  habits: { id: string; title: string; archivedAt?: string | null }[];
  challenges: PersonalChallenge[];
  busy: boolean;
  error: string | null;
  onRename: (name: string, description: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onEdit: () => void;
  onAskCancel: () => void;
}) {
  const [name, setName] = useState(challenge.name);
  const [description, setDescription] = useState(challenge.description);
  const labels = challenge.habitLabels.length
    ? challenge.habitLabels
    : challenge.habitIds.map((id) => ({ id, title: habits.find((habit) => habit.id === id)?.title ?? "Linked habit" }));
  const settled = score.status === "completed" || score.status === "expired" || score.status === "cancelled";
  const groups = contributionGroups(challenge, score);

  return (
    <div className="mt-3 grid max-h-[65vh] gap-3 overflow-y-auto pr-1 text-sm text-[var(--color-text-muted)]">
      <p className="text-white">{STATUS_LABELS[score.status]} · {timeLine(challenge, today)}</p>
      <p className="text-white">{objective(challenge)}</p>
      {challenge.description ? <p className="break-words">{challenge.description}</p> : null}
      <p>{challenge.startDate} through {challenge.endDate}</p>
      <p className="break-words">
        {labels.map((label) => {
          const habit = habits.find((entry) => entry.id === label.id);
          return habit?.archivedAt ? `${label.title} (archived)` : label.title;
        }).join(", ")}
      </p>
      <Guidance challenge={challenge} score={score} today={today} />
      {personalChallengeRecognition(challenges, challenge).length ? (
        <p>{personalChallengeRecognition(challenges, challenge).join(" · ")}</p>
      ) : null}
      {groups.length ? (
        <div>
          <p className="text-white">Recorded in this period</p>
          <ul className="mt-1 grid gap-1">
            {groups.map((group) => (
              <li key={group.label} className="break-words">{group.label}: {group.amount}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p>No recorded contribution in this period yet.</p>
      )}
      {score.status === "scheduled" ? (
        <p>You can still change the goal, habits, and dates before it starts.</p>
      ) : null}
      {score.status === "active" || score.status === "reached" ? (
        <p>The goal is locked because this challenge has already started. You can rename it, or cancel it and create another.</p>
      ) : null}
      {!settled ? (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void onRename(name, description);
          }}
        >
          <label className="grid gap-1">
            Name
            <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className="min-h-11 rounded-xl border border-white/10 bg-black/20 px-3 text-white" />
          </label>
          <label className="grid gap-1">
            Note
            <textarea value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} className="min-h-20 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-white" />
          </label>
          <button type="submit" disabled={busy} className="min-h-11 rounded-full bg-white/10 px-4 text-sm text-white disabled:opacity-60">
            {busy ? "Saving…" : "Save name"}
          </button>
        </form>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {score.status === "scheduled" ? (
          <button type="button" className="min-h-11 rounded-full px-3 text-white hover:bg-white/5" onClick={onEdit}>
            Edit goal
          </button>
        ) : null}
        {!settled ? (
          <button type="button" className="min-h-11 rounded-full px-3 text-white hover:bg-white/5" onClick={onAskCancel}>
            Cancel challenge
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-red-200">{error}</p> : null}
    </div>
  );
}

function HistoryList({
  history,
  challenges,
  onOpen,
}: {
  history: { challenge: PersonalChallenge; score: PersonalChallengeScore }[];
  challenges: PersonalChallenge[];
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = useState<"all" | "completed" | "expired" | "cancelled">("all");
  const rows = history.filter((entry) => filter === "all" || entry.score.status === filter);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2" aria-label="History filter">
        {(
          [
            ["all", "All"],
            ["completed", "Completed"],
            ["expired", "Ended below target"],
            ["cancelled", "Cancelled"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={filter === id} className={filter === id ? "min-h-11 rounded-full bg-white/10 px-3 text-sm text-white" : "min-h-11 rounded-full px-3 text-sm text-[var(--color-text-muted)]"} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">No challenges in this view yet.</p>
      ) : (
        <ul className="grid gap-3">
          {rows.map(({ challenge, score }) => (
            <li key={challenge.id}>
              <button type="button" onClick={() => onOpen(challenge.id)} className="glass-panel w-full min-w-0 rounded-[1.5rem] p-4 text-left">
                <span className="block break-words font-medium text-white">{challenge.name}</span>
                <span className="mt-1 block text-sm text-[var(--color-text-muted)]">
                  {objective(challenge)}
                </span>
                <span className="mt-1 block text-sm text-white">
                  {formatPersonalAmount(challenge.kind, score.progress, challenge.unit)} / {formatPersonalAmount(challenge.kind, challenge.target, challenge.unit)} · {STATUS_LABELS[score.status]}
                </span>
                <span className="mt-1 block text-sm text-[var(--color-text-muted)]">{challenge.startDate} through {challenge.endDate}</span>
                {personalChallengeRecognition(challenges, challenge).length ? (
                  <span className="mt-1 block text-sm text-[var(--color-text-muted)]">{personalChallengeRecognition(challenges, challenge).join(" · ")}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChallengeMark({ kind }: { kind: PersonalChallengeKind }) {
  const label = kind === "streak" ? "Streak" : kind === "consistency" ? "Consistency" : kind === "duration" ? "Time" : kind === "group" ? "Group" : "Goal";
  return (
    <span aria-hidden className="hq-text-accent mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 text-[10px] uppercase tracking-wide">
      {label.slice(0, 4)}
    </span>
  );
}

function useReachedOnce(id: string, reached: boolean) {
  const key = `hq-pc-reached:${id}`;
  const [play] = useState(() => {
    if (!reached || typeof window === "undefined") {
      return false;
    }
    return sessionStorage.getItem(key) !== "1";
  });
  if (typeof window !== "undefined") {
    if (!reached) {
      sessionStorage.removeItem(key);
    } else if (play) {
      sessionStorage.setItem(key, "1");
    }
  }
  return play && reached;
}

function objective(challenge: PersonalChallenge) {
  const names = (challenge.habitLabels.length ? challenge.habitLabels.map((label) => label.title) : ["your habit"]).join(", ");
  const amount = formatPersonalAmount(challenge.kind, challenge.target, challenge.unit);
  const times = challenge.target === 1 ? "time" : "times";
  if (challenge.kind === "completion") return `Finish ${names} ${challenge.target} ${times} by ${challenge.endDate}.`;
  if (challenge.kind === "full-finish") return `Record ${challenge.target} full ${challenge.target === 1 ? "finish" : "finishes"} of ${names} by ${challenge.endDate}.`;
  if (challenge.kind === "consistency") return `Reach ${challenge.target}% of scheduled days for ${names}.`;
  if (challenge.kind === "streak") return `Build a best run of ${challenge.target} eligible finishes by ${challenge.endDate}.`;
  if (challenge.kind === "group") return `Finish ${challenge.target} ${times} across ${names}.`;
  return `Reach ${amount} by ${challenge.endDate}.`;
}

function progressLine(challenge: PersonalChallenge, score: PersonalChallengeScore, current: string, goal: string) {
  if (challenge.kind === "consistency") {
    return `${current} consistency`;
  }
  return `${current} / ${goal}`;
}

function timeLine(challenge: PersonalChallenge, today: string) {
  if (today < challenge.startDate) {
    return shiftDateKey(today, 1) === challenge.startDate ? "Starts tomorrow" : `Starts ${challenge.startDate}`;
  }
  if (today > challenge.endDate) return `${challenge.startDate} through ${challenge.endDate}`;
  if (today === challenge.endDate) return "Ends today";
  const days = inclusiveDateSpan(today, challenge.endDate);
  return days === 1 ? "1 day left" : `${days ?? 0} days left`;
}

function contributionGroups(challenge: PersonalChallenge, score: PersonalChallengeScore) {
  const totals = new Map<string, number>();
  for (const entry of score.contributions) {
    totals.set(entry.habitId, (totals.get(entry.habitId) ?? 0) + entry.amount);
  }
  return [...totals.entries()].map(([habitId, amount]) => ({
    label: challenge.habitLabels.find((label) => label.id === habitId)?.title ?? "Habit",
    amount: formatPersonalAmount(challenge.kind, amount, challenge.unit),
  }));
}
