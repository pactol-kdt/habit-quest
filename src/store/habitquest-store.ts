"use client";

import { create } from "zustand";
import type { AuthUser } from "~/lib/auth/session-types";
import {
  buyStreakFreezeRequest,
  claimAllRewardsRequest,
  claimChallengeRewardRequest,
  claimQuestArcRewardRequest,
  claimSeasonPassLevelRequest,
  completeHabitRequest,
  completeHabitsRequest,
  completeOnboardingRequest,
  createHabitRequest,
  deleteHabitRequest,
  habitLifecycleRequest,
  equipShopItemRequest,
  purchaseShopItemRequest,
  settleSessionRequest,
  unequipShopItemRequest,
  uncompleteHabitRequest,
  progressHabitRequest,
  finishTargetRequest,
  upgradeHabitRequest,
  timerHabitRequest,
  listPersonalChallengesRequest,
  createPersonalChallengeRequest,
  updatePersonalChallengeRequest,
  cancelPersonalChallengeRequest,
  recordReflectionRequest,
  updateHabitRequest,
  updateSettingsRequest,
  type MeasuredSyncResult,
} from "~/lib/v1/requests";
import { setCloudSyncEnabled } from "~/lib/habitquest/cloud-sync";
import {
  setLocalPersistenceEnabled,
} from "~/lib/habitquest/constants";
import { applyGamePatch, type GamePatch } from "~/lib/habitquest/game-patch";
import { nextMeasuredSyncStep } from "~/lib/v1/measured-sync";
import { resolvePersistentGameState } from "~/lib/habitquest/game-resolution";
import {
  applyArchiveHabit,
  applyCreateHabit,
  applyDeleteHabit,
  applyPauseHabit,
  applyRestoreHabit,
  applyResumeHabit,
  applyUpdateHabit,
  type HabitCrudResult,
} from "~/lib/habitquest/habit-crud-mutations";
import {
  applyCompleteHabitForToday,
  applyFinishTarget,
  applyUncompleteHabitForToday,
  mergeHabitCompletionIntoState,
  mergeHabitCompletionsIntoState,
} from "~/lib/habitquest/habit-mutations";
import {
  applyBuyStreakFreeze,
  applyClaimAllRewards,
  applyClaimChallengeReward,
  applyClaimQuestArcReward,
  applyClaimSeasonPassLevel,
  applyCompleteOnboarding,
  applyUpdateSettings,
  type ClaimableKind,
} from "~/lib/habitquest/reward-claim-mutations";
import { listClaimableRewards } from "~/lib/habitquest/claimables";
import {
  applyEquipShopItem,
  applyPurchaseShopItem,
  applyUnequipShopItem,
} from "~/lib/habitquest/shop-mutations";
import {
  createCelebration,
  isStreakMilestone,
} from "~/lib/habitquest/rewards";
import { createSeedData } from "~/lib/habitquest/seed";
import {
  applyCancelPersonalChallenge,
  applyCreatePersonalChallenge,
  applyDayProgress,
  applyEditPersonalChallenge,
  applyTimerCommand,
  applyUpgradeMinimumToFull,
  nextOperationId,
  selectStarterHabits,
  settlePersonalChallenges,
  type PersonalChallengeDraft,
  type TimerCommand,
} from "@habitquest/shared";
import {
  loadHabitQuestData,
  saveHabitQuestData,
  cacheAuthUser,
  clearCachedAuthUser,
  peekCachedAuthUser,
  setGuestPlayEnabled,
} from "~/lib/habitquest/storage";
import {
  createId,
  getTodayDateKey,
} from "~/lib/habitquest/utils";
import type {
  CelebrationEvent,
  CompletionReflectionRecord,
  FloatingReward,
  HabitFormValues,
  HabitQuestData,
  RewardToast,
  SettlementRecap,
  ShopCategory,
  StarterHabitKey,
  UserSettings,
} from "~/types/habitquest";

export type HabitPendingAction =
  | "complete"
  | "uncomplete"
  | "delete"
  | "create"
  | "update"
  | "archive"
  | "restore"
  | "pause"
  | "resume";

type HabitQuestStore = HabitQuestData & {
  hydrated: boolean;
  authChecked: boolean;
  authUser: AuthUser | null;
  guestPlay: boolean;
  /** Set when a guest leaves play specifically to create an account and keep this run. */
  accountIntent: "keep" | null;
  pendingHabitIds: string[];
  pendingHabitActions: Record<string, HabitPendingAction>;
  pendingShopItemIds: string[];
  pendingClaimIds: string[];
  rewardToasts: RewardToast[];
  floatingRewards: FloatingReward[];
  celebration: CelebrationEvent | null;
  celebrationQueue: CelebrationEvent[];
  settlementRecap: SettlementRecap | null;
  dismissedSettlementThroughDate: string | null;
  hydrate: () => void;
  setAuthChecked: (checked: boolean) => void;
  setAuthUser: (user: AuthUser | null) => void;
  startGuestPlay: () => void;
  exitGuestPlay: (intent?: "keep") => void;
  projectSave: () => HabitQuestData;
  applyRemoteSave: (data: HabitQuestData, options?: ResolutionOptions) => void;
  applyAuthenticatedSave: (
    data: HabitQuestData,
    options?: ResolutionOptions,
  ) => void;
  createHabit: (values: HabitFormValues) => void;
  updateHabit: (habitId: string, values: HabitFormValues) => void;
  deleteHabit: (habitId: string) => void;
  archiveHabit: (habitId: string) => void;
  restoreHabit: (habitId: string) => void;
  pauseHabit: (habitId: string, pauseUntil: string | null) => void;
  resumeHabit: (habitId: string) => void;
  completeHabitForToday: (habitId: string, options?: { minimum?: boolean }) => void;
  uncompleteHabitForToday: (habitId: string) => void;
  adjustTodayProgress: (
    habitId: string,
    input: {
      op: "increment" | "decrement" | "set" | "reset";
      amount?: number;
      confirm?: "downgrade" | "remove" | null;
    },
  ) => { ok: true } | { ok: false; error: string; needsConfirm?: "downgrade" | "remove" };
  upgradeTodayFinish: (habitId: string) => { ok: true } | { ok: false; error: string };
  finishTodayTarget: (habitId: string) => { ok: true } | { ok: false; error: string };
  createPersonalChallenge: (
    draft: PersonalChallengeDraft,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  updatePersonalChallenge: (
    challengeId: string,
    draft: PersonalChallengeDraft,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  cancelPersonalChallenge: (
    challengeId: string,
    expectedRevision?: number,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  refreshPersonalChallenges: () => Promise<void>;
  runTimer: (
    habitId: string,
    action: { type: "start" | "pause" | "resume" | "stop" | "cancel"; replace?: "save" | "cancel" },
  ) => { ok: true } | { ok: false; error: string };
  recordCompletionReflection: (habitId: string, reflection: CompletionReflectionRecord) => void;
  claimChallengeReward: (challengeId: string) => void;
  claimQuestArcReward: (arcId: string) => void;
  claimSeasonPassLevel: (level: number) => void;
  claimAllRewards: (kinds?: ClaimableKind[]) => void;
  buyStreakFreeze: () => void;
  purchaseShopItem: (itemId: string) => void;
  equipShopItem: (itemId: string) => void;
  unequipShopItem: (category: ShopCategory) => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  /** Development only — set spendable coins (adjusts lifetime spent to match). */
  devSetSpendableCoins: (totalCoins: number) => void;
  completeOnboarding: (displayName: string, starterKeys?: StarterHabitKey[]) => Promise<boolean>;
  dismissToast: (toastId: string) => void;
  dismissFloatingReward: (rewardId: string) => void;
  dismissCelebration: () => void;
  dismissSettlementRecap: () => void;
};

const initialData = createSeedData();

const SETTLEMENT_RECAP_SEEN_KEY = "habitquest:settlement-recap-seen";

function hasSeenSettlementRecap(throughDate: string) {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return sessionStorage.getItem(SETTLEMENT_RECAP_SEEN_KEY) === throughDate;
  } catch {
    return false;
  }
}

function markSettlementRecapSeen(throughDate: string) {
  if (typeof window === "undefined") {
    return;
  }
  try {
    sessionStorage.setItem(SETTLEMENT_RECAP_SEEN_KEY, throughDate);
  } catch {
    // Ignore quota / private mode failures.
  }
}

function acceptSettlementRecap(
  recap: SettlementRecap | null,
  dismissedThroughDate: string | null,
): SettlementRecap | null {
  if (!recap) {
    return null;
  }
  if (dismissedThroughDate === recap.throughDate) {
    return null;
  }
  if (hasSeenSettlementRecap(recap.throughDate)) {
    return null;
  }
  return recap;
}

type ResolutionOptions = {
  processDailyLogin?: boolean;
};

type ResolutionResult = {
  data: HabitQuestData;
  rewardToasts: RewardToast[];
  floatingRewards: FloatingReward[];
  celebrations: CelebrationEvent[];
  settlementRecap: SettlementRecap | null;
};

function createToast(title: string, description: string): RewardToast {
  return {
    id: createId("toast"),
    type: "warning",
    title,
    description,
  };
}

function compactCelebrations(
  events: Array<CelebrationEvent | null | undefined>,
): CelebrationEvent[] {
  return events.filter((event): event is CelebrationEvent => Boolean(event));
}

function summarizeCelebrations(
  events: Array<CelebrationEvent | null | undefined>,
): CelebrationEvent[] {
  const filtered = compactCelebrations(events);
  if (filtered.length <= 1) {
    return filtered;
  }
  const [first, ...rest] = filtered;
  const description = [first.description, ...rest.map((event) => event.title)]
    .filter(Boolean)
    .join(" · ");
  return [{ ...first, description }];
}

function enqueueCelebrations(
  state: Pick<HabitQuestStore, "celebration" | "celebrationQueue">,
  incoming: CelebrationEvent[],
) {
  if (!incoming.length) {
    return {
      celebration: state.celebration,
      celebrationQueue: state.celebrationQueue,
    };
  }
  if (!state.celebration) {
    return {
      celebration: incoming[0] ?? null,
      celebrationQueue: incoming.slice(1),
    };
  }
  return {
    celebration: state.celebration,
    celebrationQueue: [...state.celebrationQueue, ...incoming],
  };
}

function currencyFloats(before: HabitQuestData, after: HabitQuestData): FloatingReward[] {
  const coins = after.wallet.totalCoins - before.wallet.totalCoins;
  const exp = after.userProgress.totalExp - before.userProgress.totalExp;
  const floats: FloatingReward[] = [];
  if (coins > 0) {
    floats.push(createFloatingReward("coins", coins, "coins"));
  }
  if (exp > 0) {
    floats.push(createFloatingReward("exp", exp, "exp"));
  }
  return floats;
}

function liveBeats(before: HabitQuestData, after: HabitQuestData): CelebrationEvent[] {
  const events: CelebrationEvent[] = [];
  if (
    after.userProgress.currentStreak > before.userProgress.currentStreak &&
    isStreakMilestone(after.userProgress.currentStreak)
  ) {
    events.push(
      createCelebration(
        "streak-milestone",
        `${after.userProgress.currentStreak}-day streak`,
        "Your consistency just crossed a milestone.",
      ),
    );
  }
  return events;
}

function createFloatingReward(
  kind: FloatingReward["kind"],
  value: number,
  label: string,
): FloatingReward {
  return {
    id: createId("fx"),
    kind,
    value,
    label,
  };
}

function persistData(nextData: HabitQuestData) {
  saveHabitQuestData(nextData);
  return nextData;
}

/** Local cache only — guest + signed-in optimistic cache. Never posts full saves. */
function persistLocalOnly(nextData: HabitQuestData) {
  saveHabitQuestData(nextData);
  return nextData;
}

function mergeAuthoritativeProgress(
  data: HabitQuestData,
  result: Extract<MeasuredSyncResult, { status: "ok" }>,
): HabitQuestData {
  const dayProgress = [...(data.dayProgress ?? [])];
  for (const row of result.dayProgress) {
    const index = dayProgress.findIndex(
      (entry) => entry.habitId === row.habitId && entry.date === row.date,
    );
    if (index === -1) {
      dayProgress.push(row);
    } else if (row.revision >= dayProgress[index]!.revision) {
      dayProgress[index] = row;
    }
  }
  return persistLocalOnly({
    ...data,
    dayProgress,
    activeTimer: result.activeTimer,
  });
}

async function finishMeasuredSync(
  habitId: string,
  seq: number,
  snapshot: HabitQuestData,
  title: string,
  request: () => Promise<MeasuredSyncResult>,
  set: (partial: Partial<HabitQuestStore> | ((state: HabitQuestStore) => Partial<HabitQuestStore>)) => void,
  get: () => HabitQuestStore,
) {
  let result = await request();
  let retried = false;
  if (nextMeasuredSyncStep(result, retried) === "retry") {
    retried = true;
    result = await request();
  }
  if (!isCurrentHabitMutation(habitId, seq)) {
    return;
  }
  const step = nextMeasuredSyncStep(result, retried);
  if (step === "keep" && result.status === "ok") {
    const merged = mergeAuthoritativeProgress(projectData(get()), result);
    set((current) => ({ ...current, ...merged }));
    return;
  }
  if (step === "keep") {
    set((current) => ({
      ...current,
      ...pushWarningState(
        current,
        title,
        "This device kept the change. Refresh to confirm it reached your account.",
      ),
    }));
    return;
  }
  const restored = persistLocalOnly(snapshot);
  set((current) => ({
    ...current,
    ...restored,
    ...pushWarningState(
      current,
      title,
      result.status === "unauthenticated" ? "Sign in again to sync this change." : result.status === "error" ? result.error : "Sign in again to sync this change.",
    ),
  }));
}

function applyServerPatch(current: HabitQuestData, patch: GamePatch): HabitQuestData {
  return persistLocalOnly(applyGamePatch(current, patch));
}

/**
 * Habit membership lives in the store + surgical APIs. Stale mutation snapshots
 * must not resurrect deleted habits (or drop concurrent creates) when a later
 * complete / undo / purchase reapplies `mutation.data`.
 */
function withLiveHabitMembership(
  data: HabitQuestData,
  options?: { excludeHabitId?: string },
): HabitQuestData {
  let habits = useHabitQuestStore.getState().habits;
  if (options?.excludeHabitId) {
    habits = habits.filter((habit) => habit.id !== options.excludeHabitId);
  }
  return { ...data, habits };
}

function projectData(state: HabitQuestStore): HabitQuestData {
  return {
    version: state.version,
    habits: state.habits,
    completions: state.completions,
    achievements: state.achievements,
    challenges: state.challenges,
    shopItems: state.shopItems,
    equippedItems: state.equippedItems,
    wallet: state.wallet,
    dailyRewards: state.dailyRewards,
    levelUnlocks: state.levelUnlocks,
    userProgress: state.userProgress,
    settings: state.settings,
    rewardSystems: state.rewardSystems,
    questArcs: state.questArcs,
    seasonPass: state.seasonPass,
    dayProgress: state.dayProgress ?? [],
    activeTimer: state.activeTimer ?? null,
    personalChallenges: state.personalChallenges ?? [],
  };
}

function resolveGameState(
  baseData: HabitQuestData,
  options: ResolutionOptions = {},
): ResolutionResult {
  const today = getTodayDateKey();
  let skipDailyLoginPayout = false;

  if (options.processDailyLogin) {
    const sessionKey = `habitquest:daily-login-claimed:${today}`;
    try {
      skipDailyLoginPayout =
        typeof sessionStorage !== "undefined" &&
        sessionStorage.getItem(sessionKey) === "1";
    } catch {
      skipDailyLoginPayout = false;
    }
  }

  const resolution = resolvePersistentGameState(baseData, {
    processDailyLogin: options.processDailyLogin,
    skipDailyLoginPayout,
    today,
  });

  if (options.processDailyLogin) {
    const sessionKey = `habitquest:daily-login-claimed:${today}`;
    try {
      sessionStorage.setItem(sessionKey, "1");
    } catch {
      // Ignore sessionStorage failures.
    }
  }

  return {
    data: resolution.data,
    rewardToasts: [],
    floatingRewards: resolution.floatingRewards,
    celebrations: resolution.celebrations,
    settlementRecap: resolution.settlementRecap,
  };
}

async function settleAuthenticatedSession() {
  if (!useHabitQuestStore.getState().authUser) {
    return;
  }
  try {
    const result = await settleSessionRequest();
    if (result.status !== "ok") {
      return;
    }
    const { status: _status, settlementRecap, granted: _granted, ...patch } = result;
    useHabitQuestStore.setState((current) => {
      const merged = applyServerPatch(projectData(current), patch);
      const dismissed = current.dismissedSettlementThroughDate;
      return {
        ...current,
        ...merged,
        settlementRecap: acceptSettlementRecap(
          settlementRecap ?? current.settlementRecap,
          dismissed,
        ),
      };
    });
  } catch {
    // Boot still succeeds offline; settle retries on next refresh.
  }
}

function mergeTransientState(
  state: HabitQuestStore,
  resolution: ResolutionResult,
) {
  const nextRecap = resolution.settlementRecap;
  let settlementRecap = state.settlementRecap;

  if (nextRecap) {
    // Never revive a recap the user already dismissed (or already saw this session).
    if (
      state.dismissedSettlementThroughDate === nextRecap.throughDate ||
      hasSeenSettlementRecap(nextRecap.throughDate)
    ) {
      settlementRecap = null;
    } else {
      settlementRecap = nextRecap;
    }
  }

  return {
    ...resolution.data,
    rewardToasts: [
      ...state.rewardToasts,
      ...resolution.rewardToasts.filter((toast) => toast.type === "warning"),
    ],
    floatingRewards: [...state.floatingRewards, ...resolution.floatingRewards],
    ...enqueueCelebrations(state, resolution.celebrations),
    settlementRecap,
  };
}

function pushWarningState(state: HabitQuestStore, title: string, description: string) {
  return {
    rewardToasts: [
      createToast(title, description),
      ...state.rewardToasts.filter((toast) => toast.title !== title),
    ],
  };
}

const habitMutationSeq = new Map<string, number>();
const shopMutationSeq = new Map<string, number>();

function withHabitPending(
  current: Pick<HabitQuestStore, "pendingHabitIds" | "pendingHabitActions">,
  habitId: string,
  action: HabitPendingAction,
) {
  return {
    pendingHabitIds: current.pendingHabitIds.includes(habitId)
      ? current.pendingHabitIds
      : [...current.pendingHabitIds, habitId],
    pendingHabitActions: {
      ...current.pendingHabitActions,
      [habitId]: action,
    },
  };
}

function withoutHabitPending(
  current: Pick<HabitQuestStore, "pendingHabitIds" | "pendingHabitActions">,
  habitId: string,
) {
  const { [habitId]: _removed, ...pendingHabitActions } = current.pendingHabitActions;
  return {
    pendingHabitIds: current.pendingHabitIds.filter((id) => id !== habitId),
    pendingHabitActions,
  };
}

function nextHabitMutationSeq(habitId: string) {
  const next = (habitMutationSeq.get(habitId) ?? 0) + 1;
  habitMutationSeq.set(habitId, next);
  return next;
}

function isCurrentHabitMutation(habitId: string, seq: number) {
  return habitMutationSeq.get(habitId) === seq;
}

function runLifecycle(
  get: () => HabitQuestStore,
  set: (
    partial:
      | Partial<HabitQuestStore>
      | ((state: HabitQuestStore) => Partial<HabitQuestStore>),
  ) => void,
  habitId: string,
  action: "archive" | "restore" | "pause" | "resume",
  pauseUntil: string | null,
  mutation: HabitCrudResult,
) {
  const state = get();
  if (state.pendingHabitIds.includes(habitId)) {
    return;
  }
  if (!mutation.ok) {
    set((current) => ({
      ...pushWarningState(current, "Couldn’t update habit", mutation.error),
    }));
    return;
  }

  const seq = nextHabitMutationSeq(habitId);
  const applyLocal = () => {
    const live = withLiveHabitMembership(mutation.data);
    const nextById = new Map(mutation.data.habits.map((habit) => [habit.id, habit]));
    const habits = live.habits.map((habit) => {
      const next = nextById.get(habit.id);
      if (!next) {
        return habit;
      }
      if (habit.id === habitId) {
        return next;
      }
      if (habit.stackAfterHabitId === habitId && next.stackAfterHabitId !== habitId) {
        return { ...habit, stackAfterHabitId: next.stackAfterHabitId };
      }
      return habit;
    });
    const resolution = resolveGameState({ ...live, habits });
    const persisted = persistLocalOnly(resolution.data);
    set((current) => ({
      ...mergeTransientState(current, { ...resolution, data: persisted }),
      ...withoutHabitPending(current, habitId),
    }));
  };

  if (!state.authUser) {
    applyLocal();
    return;
  }

  set((current) => ({
    ...withHabitPending(current, habitId, action),
  }));

  void habitLifecycleRequest(habitId, action, pauseUntil)
    .then((result) => {
      if (!isCurrentHabitMutation(habitId, seq)) {
        return;
      }
      if (result.status !== "ok") {
        set((current) => ({
          ...withoutHabitPending(current, habitId),
          ...pushWarningState(
            current,
            "Update failed",
            result.status === "unauthenticated" ? "Sign in again to save habits." : result.error,
          ),
        }));
        return;
      }
      applyLocal();
    })
    .catch((error) => {
      if (!isCurrentHabitMutation(habitId, seq)) {
        return;
      }
      set((current) => ({
        ...withoutHabitPending(current, habitId),
        ...pushWarningState(
          current,
          "Update failed",
          error instanceof Error ? error.message : "Network error while updating habit.",
        ),
      }));
    });
}

type QueuedHabitComplete = {
  habitId: string;
  seq: number;
  dateKey: string;
  minimum: boolean;
};

const COMPLETE_BATCH_MS = 140;
const completeFlushQueue = new Map<string, QueuedHabitComplete>();
let completeFlushTimer: ReturnType<typeof setTimeout> | null = null;
let completeFlushInFlight: Promise<void> | null = null;

function trackHabitFlush(work: Promise<void>) {
  const tracked = work.finally(() => {
    if (completeFlushInFlight === tracked) {
      completeFlushInFlight = null;
    }
  });
  completeFlushInFlight = tracked;
  return tracked;
}

/** Finish queued clears before a claim so the server can see those completions. */
async function waitForHabitCompletes() {
  if (completeFlushTimer) {
    clearTimeout(completeFlushTimer);
    completeFlushTimer = null;
    await trackHabitFlush(flushHabitCompletes());
  }
  while (completeFlushInFlight) {
    await completeFlushInFlight;
  }
  if (completeFlushQueue.size) {
    await trackHabitFlush(flushHabitCompletes());
  }
}

function isAlreadyClearedError(error: string) {
  return /already completed today/i.test(error);
}

function rollbackHabitCompleteFailure(
  habitId: string,
  dateKey: string,
  error: string,
) {
  if (isAlreadyClearedError(error)) {
    useHabitQuestStore.setState((current) => ({
      ...current,
      ...withoutHabitPending(current, habitId),
    }));
    return;
  }

  const rolledBack = persistLocalOnly(
    mergeHabitCompletionIntoState(projectData(useHabitQuestStore.getState()), {
      habitId,
      date: dateKey,
      completion: null,
      rewardSystems: useHabitQuestStore.getState().rewardSystems,
    }),
  );
  useHabitQuestStore.setState((current) => ({
    ...current,
    ...rolledBack,
    ...withoutHabitPending(current, habitId),
    ...pushWarningState(
      { ...current, ...rolledBack } as HabitQuestStore,
      "Clear failed",
      error,
    ),
  }));
}

function habitCommandPatch(
  result: Omit<GamePatch, "completions" | "rewardSystems"> & {
    habitId?: string;
    date: string;
    completion?: HabitQuestData["completions"][number] | null;
    completions?: Array<{ habitId: string; completion: HabitQuestData["completions"][number] }>;
    rewardSystems:
      | Pick<HabitQuestData["rewardSystems"], "todayCombo" | "comboDate">
      | HabitQuestData["rewardSystems"];
  },
): GamePatch {
  const {
    habitId: _habitId,
    date: _date,
    completion,
    completions,
    rewardSystems,
    ...rest
  } = result;
  const patch: GamePatch = { ...rest };
  if (rewardSystems && "streakFreezes" in rewardSystems) {
    patch.rewardSystems = rewardSystems;
  }
  if (completion) {
    patch.completions = [completion];
  } else if (completions?.length) {
    patch.completions = completions.map((entry) => entry.completion);
  } else if (result.completion === null && result.habitId) {
    patch.removedCompletions = [{ habitId: result.habitId, date: result.date }];
  }
  return patch;
}

function applyHabitCompleteSuccess(
  habitId: string,
  result: Omit<GamePatch, "completions" | "rewardSystems"> & {
    habitId: string;
    date: string;
    completion: HabitQuestData["completions"][number] | null;
    rewardSystems:
      | Pick<HabitQuestData["rewardSystems"], "todayCombo" | "comboDate">
      | HabitQuestData["rewardSystems"];
  },
) {
  const before = projectData(useHabitQuestStore.getState());
  const merged = mergeHabitCompletionIntoState(before, {
    habitId: result.habitId,
    date: result.date,
    completion: result.completion,
    rewardSystems: {
      todayCombo: result.rewardSystems.todayCombo,
      comboDate: result.rewardSystems.comboDate,
    },
  });
  const patched = applyServerPatch(merged, habitCommandPatch(result));
  const floats = currencyFloats(before, patched);

  useHabitQuestStore.setState((current) => ({
    ...current,
    ...patched,
    floatingRewards: [...current.floatingRewards, ...floats],
    ...withoutHabitPending(current, habitId),
  }));
}

async function flushHabitCompletes() {
  const queued = [...completeFlushQueue.values()].filter((entry) =>
    isCurrentHabitMutation(entry.habitId, entry.seq),
  );
  completeFlushQueue.clear();
  if (!queued.length || !useHabitQuestStore.getState().authUser) {
    return;
  }

  const dateKey = queued[0]!.dateKey;
  const batch = queued.filter((entry) => entry.dateKey === dateKey);

  if (batch.length === 1) {
    const entry = batch[0]!;
    try {
      const result = await completeHabitRequest(entry.habitId, entry.dateKey, entry.minimum);
      if (!isCurrentHabitMutation(entry.habitId, entry.seq)) {
        return;
      }
      if (result.status !== "ok") {
        rollbackHabitCompleteFailure(
          entry.habitId,
          entry.dateKey,
          result.status === "unauthenticated"
            ? "Sign in again to save habit clears."
            : result.error,
        );
        return;
      }
      applyHabitCompleteSuccess(entry.habitId, result);
    } catch (error) {
      if (!isCurrentHabitMutation(entry.habitId, entry.seq)) {
        return;
      }
      rollbackHabitCompleteFailure(
        entry.habitId,
        entry.dateKey,
        error instanceof Error ? error.message : "Network error while saving clear.",
      );
    }
    return;
  }

  const habitIds = batch.map((entry) => entry.habitId);
  const minimumHabitIds = batch.filter((entry) => entry.minimum).map((entry) => entry.habitId);
  const seqById = new Map(batch.map((entry) => [entry.habitId, entry.seq] as const));

  try {
    const result = await completeHabitsRequest(habitIds, dateKey, minimumHabitIds);
    const stillCurrent = habitIds.filter((habitId) =>
      isCurrentHabitMutation(habitId, seqById.get(habitId) ?? -1),
    );
    if (!stillCurrent.length) {
      return;
    }

    if (result.status !== "ok") {
      const message =
        result.status === "unauthenticated"
          ? "Sign in again to save habit clears."
          : result.error;
      for (const habitId of stillCurrent) {
        rollbackHabitCompleteFailure(habitId, dateKey, message);
      }
      return;
    }

    const completedIds = new Set(result.completions.map((entry) => entry.habitId));
    const before = projectData(useHabitQuestStore.getState());
    const merged = mergeHabitCompletionsIntoState(before, {
      date: result.date,
      completions: result.completions.map((entry) => ({
        habitId: entry.habitId,
        completion: entry.completion,
      })),
      rewardSystems: {
        todayCombo: result.rewardSystems.todayCombo,
        comboDate: result.rewardSystems.comboDate,
      },
    });
    const patched = applyServerPatch(merged, habitCommandPatch(result));
    const floats = currencyFloats(before, patched);

    useHabitQuestStore.setState((current) => {
      let pendingHabitIds = current.pendingHabitIds;
      let pendingHabitActions = current.pendingHabitActions;
      for (const habitId of stillCurrent) {
        if (!completedIds.has(habitId)) {
          continue;
        }
        const cleared = withoutHabitPending(
          { pendingHabitIds, pendingHabitActions },
          habitId,
        );
        pendingHabitIds = cleared.pendingHabitIds;
        pendingHabitActions = cleared.pendingHabitActions;
      }
      return {
        ...current,
        ...patched,
        floatingRewards: [...current.floatingRewards, ...floats],
        pendingHabitIds,
        pendingHabitActions,
      };
    });

    for (const habitId of stillCurrent) {
      if (!completedIds.has(habitId)) {
        rollbackHabitCompleteFailure(habitId, dateKey, "Clear was skipped by the server.");
      }
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Network error while saving clears.";
    for (const entry of batch) {
      if (!isCurrentHabitMutation(entry.habitId, entry.seq)) {
        continue;
      }
      rollbackHabitCompleteFailure(entry.habitId, entry.dateKey, message);
    }
  }
}

function enqueueHabitComplete(
  habitId: string,
  seq: number,
  dateKey: string,
  minimum = false,
) {
  completeFlushQueue.set(habitId, { habitId, seq, dateKey, minimum });
  if (completeFlushTimer) {
    clearTimeout(completeFlushTimer);
  }
  completeFlushTimer = setTimeout(() => {
    completeFlushTimer = null;
    void trackHabitFlush(flushHabitCompletes());
  }, COMPLETE_BATCH_MS);
}

function nextShopMutationSeq(key: string) {
  const next = (shopMutationSeq.get(key) ?? 0) + 1;
  shopMutationSeq.set(key, next);
  return next;
}

function isCurrentShopMutation(key: string, seq: number) {
  return shopMutationSeq.get(key) === seq;
}

function rollbackClaimFailure(
  snapshot: HabitQuestData,
  pendingKeys: string | string[],
  seqKey: string,
  seq: number,
  error: string,
) {
  if (!isCurrentShopMutation(seqKey, seq)) {
    return;
  }
  const keys = new Set(Array.isArray(pendingKeys) ? pendingKeys : [pendingKeys]);
  const rolledBack = persistLocalOnly(snapshot);
  useHabitQuestStore.setState((current) => ({
    ...current,
    ...rolledBack,
    pendingClaimIds: current.pendingClaimIds.filter((id) => !keys.has(id)),
    ...pushWarningState(
      { ...current, ...rolledBack } as HabitQuestStore,
      "Claim failed",
      error,
    ),
  }));
}

async function runClaimAgainstCloud(
  snapshot: HabitQuestData,
  pendingKeys: string | string[],
  seqKey: string,
  seq: number,
  claim: () => Promise<
    | { status: "ok"; wallet: HabitQuestData["wallet"]; userProgress: HabitQuestData["userProgress"]; challenges?: HabitQuestData["challenges"]; questArcs?: HabitQuestData["questArcs"]; seasonPass?: HabitQuestData["seasonPass"]; rewardSystems?: HabitQuestData["rewardSystems"]; shopItems?: HabitQuestData["shopItems"] }
    | { status: "unauthenticated" }
    | { status: "error"; error: string }
  >,
  applyOk: (result: {
    wallet: HabitQuestData["wallet"];
    userProgress: HabitQuestData["userProgress"];
    challenges?: HabitQuestData["challenges"];
    questArcs?: HabitQuestData["questArcs"];
    seasonPass?: HabitQuestData["seasonPass"];
    rewardSystems?: HabitQuestData["rewardSystems"];
    shopItems?: HabitQuestData["shopItems"];
  }) => void,
) {
  const keys = new Set(Array.isArray(pendingKeys) ? pendingKeys : [pendingKeys]);
  if (!useHabitQuestStore.getState().authUser) {
    useHabitQuestStore.setState((current) => ({
      pendingClaimIds: current.pendingClaimIds.filter((id) => !keys.has(id)),
    }));
    return;
  }
  await waitForHabitCompletes();
  if (!isCurrentShopMutation(seqKey, seq)) {
    return;
  }
  const result = await claim();

  if (!isCurrentShopMutation(seqKey, seq)) {
    return;
  }
  if (result.status !== "ok") {
    rollbackClaimFailure(
      snapshot,
      pendingKeys,
      seqKey,
      seq,
      result.status === "unauthenticated"
        ? "Sign in again to claim rewards."
        : result.error,
    );
    return;
  }

  applyOk(result);
}

export const useHabitQuestStore = create<HabitQuestStore>((set, get) => ({
  ...initialData,
  hydrated: false,
  authChecked: false,
  authUser: null,
  guestPlay: false,
  accountIntent: null,
  pendingHabitIds: [],
  pendingHabitActions: {},
  pendingShopItemIds: [],
  pendingClaimIds: [],
  rewardToasts: [],
  floatingRewards: [],
  celebration: null,
  celebrationQueue: [],
  settlementRecap: null,
  dismissedSettlementThroughDate: null,
  hydrate: () => {
    if (get().hydrated) {
      return;
    }

    const loaded = loadHabitQuestData();
    const data = peekCachedAuthUser()
      ? loaded
      : settlePersonalChallenges(loaded, getTodayDateKey(), new Date().toISOString()).data;
    const resolution = resolveGameState(data, { processDailyLogin: true });
    const persisted = persistData(resolution.data);
    const dismissed = get().dismissedSettlementThroughDate;

    set({
      ...persisted,
      hydrated: true,
      rewardToasts: resolution.rewardToasts,
      floatingRewards: resolution.floatingRewards,
      ...enqueueCelebrations({ celebration: null, celebrationQueue: [] }, resolution.celebrations),
      settlementRecap: acceptSettlementRecap(resolution.settlementRecap, dismissed),
    });
  },
  setAuthChecked: (checked) => {
    set({ authChecked: checked });
  },
  setAuthUser: (user) => {
    if (user) {
      setLocalPersistenceEnabled(false);
      cacheAuthUser(user);
      setGuestPlayEnabled(false);
      set({ authUser: user, guestPlay: false });
      return;
    }
    setLocalPersistenceEnabled(true);
    clearCachedAuthUser();
    set({ authUser: null, guestPlay: false, accountIntent: null });
  },
  startGuestPlay: () => {
    setCloudSyncEnabled(false);
    setLocalPersistenceEnabled(true);
    setGuestPlayEnabled(true);
    clearCachedAuthUser();
    set({ authUser: null, guestPlay: true, authChecked: true, accountIntent: null });
    get().hydrate();
  },
  exitGuestPlay: (intent) => {
    setGuestPlayEnabled(false);
    set({ guestPlay: false, accountIntent: intent === "keep" ? "keep" : null });
  },
  projectSave: () => projectData(get()),
  applyRemoteSave: (data, options = {}) => {
    const resolution = resolveGameState(data, {
      processDailyLogin: options.processDailyLogin ?? false,
    });
    const persisted = persistData(resolution.data);

    set({
      ...persisted,
      hydrated: true,
      rewardToasts: [
        ...get().rewardToasts,
        ...resolution.rewardToasts,
      ],
      floatingRewards: [
        ...get().floatingRewards,
        ...resolution.floatingRewards,
      ],
      ...enqueueCelebrations(get(), resolution.celebrations),
      settlementRecap: (() => {
        const accepted = acceptSettlementRecap(
          resolution.settlementRecap,
          get().dismissedSettlementThroughDate,
        );
        if (resolution.settlementRecap) {
          return accepted;
        }
        return get().settlementRecap;
      })(),
    });
  },
  applyAuthenticatedSave: (data, options = {}) => {
    setLocalPersistenceEnabled(false);

    // Optimistic UI only — server settle is the durable grant path.
    const resolution = resolveGameState(data, {
      processDailyLogin: options.processDailyLogin ?? false,
    });
    saveHabitQuestData(resolution.data);

    const dismissed = get().dismissedSettlementThroughDate;

    set({
      ...resolution.data,
      hydrated: true,
      authChecked: true,
      rewardToasts: resolution.rewardToasts,
      floatingRewards: resolution.floatingRewards,
      ...enqueueCelebrations({ celebration: null, celebrationQueue: [] }, resolution.celebrations),
      settlementRecap: acceptSettlementRecap(resolution.settlementRecap, dismissed),
    });

    if (options.processDailyLogin) {
      void settleAuthenticatedSession();
    }
  },
  createHabit: (rawValues) => {
    const state = get();
    const mutation = applyCreateHabit(projectData(state), rawValues);
    if (!mutation.ok || !mutation.habit) {
      set((current) => ({
        ...current,
        ...pushWarningState(
          current,
          "Couldn’t create habit",
          mutation.ok ? "Missing habit." : mutation.error,
        ),
      }));
      return;
    }

    const habitId = mutation.habitId;
    const seq = nextHabitMutationSeq(habitId);
    const resolution = resolveGameState(mutation.data);
    const persisted = persistLocalOnly(resolution.data);

    set((current) => ({
      ...mergeTransientState(current, { ...resolution, data: persisted }),
      ...withHabitPending(current, habitId, "create"),
    }));

    if (!get().authUser) {
      set((current) => ({
        ...current,
        ...withoutHabitPending(current, habitId),
      }));
      return;
    }

    void createHabitRequest(rawValues, habitId)
      .then((result) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        if (result.status !== "ok") {
          const restored = persistLocalOnly({
            ...projectData(get()),
            habits: get().habits.filter((entry) => entry.id !== habitId),
          });
          set((current) => ({
            ...current,
            ...restored,
            ...withoutHabitPending(current, habitId),
            ...pushWarningState(
              { ...current, ...restored } as HabitQuestStore,
              "Sync failed",
              result.status === "unauthenticated"
                ? "Sign in again to save habits."
                : result.error,
            ),
          }));
          return;
        }

        set((current) => ({
          ...current,
          ...withoutHabitPending(current, habitId),
          habits: result.habit
            ? current.habits.map((entry) => (entry.id === habitId ? result.habit! : entry))
            : current.habits,
        }));
      })
      .catch((error) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        const restored = persistLocalOnly({
          ...projectData(get()),
          habits: get().habits.filter((entry) => entry.id !== habitId),
        });
        set((current) => ({
          ...current,
          ...restored,
          ...withoutHabitPending(current, habitId),
          ...pushWarningState(
            { ...current, ...restored } as HabitQuestStore,
            "Sync failed",
            error instanceof Error ? error.message : "Network error while creating habit.",
          ),
        }));
      });
  },
  updateHabit: (habitId, rawValues) => {
    const state = get();
    if (state.pendingHabitIds.includes(habitId)) {
      return;
    }

    const snapshot = projectData(state);
    const mutation = applyUpdateHabit(snapshot, habitId, rawValues);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Couldn’t update habit", mutation.error),
      }));
      return;
    }

    const seq = nextHabitMutationSeq(habitId);
    const resolution = resolveGameState(mutation.data);
    const persisted = persistLocalOnly(resolution.data);

    set((current) => ({
      ...mergeTransientState(current, { ...resolution, data: persisted }),
      ...withHabitPending(current, habitId, "update"),
    }));

    if (!get().authUser) {
      set((current) => ({
        ...current,
        ...withoutHabitPending(current, habitId),
      }));
      return;
    }

    void updateHabitRequest(habitId, rawValues)
      .then((result) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        if (result.status !== "ok") {
          const rolledBack = persistLocalOnly(snapshot);
          set((current) => ({
            ...current,
            ...rolledBack,
            ...withoutHabitPending(current, habitId),
            ...pushWarningState(
              { ...current, ...rolledBack } as HabitQuestStore,
              "Sync failed",
              result.status === "unauthenticated"
                ? "Sign in again to save habits."
                : result.error,
            ),
          }));
          return;
        }

        set((current) => {
          const nextData = persistLocalOnly({
            ...projectData(current),
            habits: result.habit
              ? current.habits.map((entry) => (entry.id === habitId ? result.habit! : entry))
              : current.habits,
          });
          return {
            ...current,
            ...nextData,
            ...withoutHabitPending(current, habitId),
          };
        });
      })
      .catch((error) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        const rolledBack = persistLocalOnly(snapshot);
        set((current) => ({
          ...current,
          ...rolledBack,
          ...withoutHabitPending(current, habitId),
          ...pushWarningState(
            { ...current, ...rolledBack } as HabitQuestStore,
            "Sync failed",
            error instanceof Error ? error.message : "Network error while updating habit.",
          ),
        }));
      });
  },
  deleteHabit: (habitId) => {
    const state = get();
    if (state.pendingHabitIds.includes(habitId)) {
      return;
    }

    const snapshot = projectData(state);
    const mutation = applyDeleteHabit(snapshot, habitId);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Couldn’t delete habit", mutation.error),
      }));
      return;
    }

    const seq = nextHabitMutationSeq(habitId);
    if (!get().authUser) {
      const resolution = resolveGameState(
        withLiveHabitMembership(mutation.data, { excludeHabitId: habitId }),
      );
      const persisted = persistLocalOnly(resolution.data);
      set((current) => ({
        ...mergeTransientState(current, { ...resolution, data: persisted }),
      }));
      return;
    }

    set((current) => ({
      ...current,
      ...withHabitPending(current, habitId, "delete"),
    }));

    void deleteHabitRequest(habitId)
      .then((result) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        if (result.status !== "ok") {
          set((current) => ({
            ...current,
            ...withoutHabitPending(current, habitId),
            ...pushWarningState(
              current,
              "Delete failed",
              result.status === "unauthenticated"
                ? "Sign in again to save habits."
                : result.error,
            ),
          }));
          return;
        }

        const resolution = resolveGameState(
          withLiveHabitMembership(mutation.data, { excludeHabitId: habitId }),
        );
        const persisted = persistLocalOnly(resolution.data);
        set((current) => ({
          ...mergeTransientState(current, { ...resolution, data: persisted }),
          ...withoutHabitPending(current, habitId),
          userProgress: result.userProgress
            ? { ...persisted.userProgress, ...result.userProgress }
            : persisted.userProgress,
        }));
      })
      .catch((error) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        set((current) => ({
          ...current,
          ...withoutHabitPending(current, habitId),
          ...pushWarningState(
            current,
            "Delete failed",
            error instanceof Error ? error.message : "Network error while deleting habit.",
          ),
        }));
      });
  },
  archiveHabit: (habitId) => {
    runLifecycle(get, set, habitId, "archive", null, applyArchiveHabit(projectData(get()), habitId));
  },
  restoreHabit: (habitId) => {
    runLifecycle(get, set, habitId, "restore", null, applyRestoreHabit(projectData(get()), habitId));
  },
  pauseHabit: (habitId, pauseUntil) => {
    runLifecycle(
      get,
      set,
      habitId,
      "pause",
      pauseUntil,
      applyPauseHabit(projectData(get()), habitId, pauseUntil),
    );
  },
  resumeHabit: (habitId) => {
    runLifecycle(get, set, habitId, "resume", null, applyResumeHabit(projectData(get()), habitId));
  },
  completeHabitForToday: (habitId, options) => {
    const state = get();
    if (state.pendingHabitIds.includes(habitId)) {
      return;
    }

    const today = getTodayDateKey();
    const snapshot = projectData(state);
    const minimum = Boolean(options?.minimum);
    const mutation = applyCompleteHabitForToday(snapshot, habitId, today, { minimum });
    if (!mutation.ok) {
      return;
    }

    const seq = nextHabitMutationSeq(habitId);
    const optimisticResolution = resolveGameState(mutation.data);
    const optimisticPersisted = persistLocalOnly(optimisticResolution.data);

    set((current) => ({
      ...mergeTransientState(current, {
        ...optimisticResolution,
        data: optimisticPersisted,
        floatingRewards: currencyFloats(snapshot, optimisticPersisted),
        celebrations: summarizeCelebrations([
          ...liveBeats(snapshot, optimisticPersisted),
          ...optimisticResolution.celebrations,
        ]),
      }),
      ...withHabitPending(current, habitId, "complete"),
    }));

    if (!get().authUser) {
      set((current) => ({
        ...current,
        ...withoutHabitPending(current, habitId),
      }));
      return;
    }

    enqueueHabitComplete(habitId, seq, today, minimum);
  },
  uncompleteHabitForToday: (habitId) => {
    const state = get();
    if (state.pendingHabitIds.includes(habitId)) {
      return;
    }

    completeFlushQueue.delete(habitId);

    const today = getTodayDateKey();
    const snapshot = projectData(state);
    const mutation = applyUncompleteHabitForToday(snapshot, habitId, today);
    if (!mutation.ok) {
      return;
    }

    const seq = nextHabitMutationSeq(habitId);
    const optimisticResolution = resolveGameState(mutation.data);
    const optimisticPersisted = persistLocalOnly(optimisticResolution.data);

    set((current) => ({
      ...mergeTransientState(current, {
        ...optimisticResolution,
        data: optimisticPersisted,
        floatingRewards: [],
        celebrations: [],
      }),
      ...withHabitPending(current, habitId, "uncomplete"),
    }));

    if (!get().authUser) {
      set((current) => ({
        ...current,
        ...withoutHabitPending(current, habitId),
      }));
      return;
    }

    void uncompleteHabitRequest(habitId, today)
      .then((result) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }

        if (result.status !== "ok") {
          const priorCompletion = snapshot.completions.find(
            (entry) => entry.habitId === habitId && entry.date === today,
          );
          const rolledBack = persistLocalOnly(
            mergeHabitCompletionIntoState(projectData(get()), {
              habitId,
              date: today,
              completion: priorCompletion ?? null,
              rewardSystems: snapshot.rewardSystems,
            }),
          );
          set((current) => ({
            ...current,
            ...rolledBack,
            ...withoutHabitPending(current, habitId),
            ...pushWarningState(
              { ...current, ...rolledBack } as HabitQuestStore,
              "Undo failed",
              result.status === "unauthenticated"
                ? "Sign in again to sync habit undos."
                : result.error,
            ),
          }));
          return;
        }

        const merged = mergeHabitCompletionIntoState(projectData(get()), {
          habitId: result.habitId,
          date: result.date,
          completion: result.completion,
          rewardSystems: {
            todayCombo: result.rewardSystems.todayCombo,
            comboDate: result.rewardSystems.comboDate,
          },
        });
        const patched = applyServerPatch(merged, habitCommandPatch(result));

        set((current) => ({
          ...current,
          ...patched,
          ...withoutHabitPending(current, habitId),
        }));
      })
      .catch((error) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        const priorCompletion = snapshot.completions.find(
          (entry) => entry.habitId === habitId && entry.date === today,
        );
        const rolledBack = persistLocalOnly(
          mergeHabitCompletionIntoState(projectData(get()), {
            habitId,
            date: today,
            completion: priorCompletion ?? null,
            rewardSystems: snapshot.rewardSystems,
          }),
        );
        set((current) => ({
          ...current,
          ...rolledBack,
          ...withoutHabitPending(current, habitId),
          ...pushWarningState(
            { ...current, ...rolledBack } as HabitQuestStore,
            "Undo failed",
            error instanceof Error ? error.message : "Network error while undoing clear.",
          ),
        }));
      });
  },
  recordCompletionReflection: (habitId, reflection) => {
    const today = getTodayDateKey();
    const snapshot = projectData(get());
    const existing = snapshot.completions.find(
      (entry) => entry.habitId === habitId && entry.date === today,
    );
    if (!existing || existing.reflection) {
      return;
    }

    const persisted = persistLocalOnly({
      ...snapshot,
      completions: snapshot.completions.map((entry) =>
        entry.id === existing.id ? { ...entry, reflection } : entry,
      ),
    });
    set((current) => ({
      ...current,
      completions: persisted.completions,
    }));

    if (!get().authUser) {
      return;
    }

    const completionId = existing.id;
    void (async () => {
      await waitForHabitCompletes();
      const result = await recordReflectionRequest(habitId, today, reflection);
      if (result.status === "ok") {
        useHabitQuestStore.setState((current) => ({
          ...current,
          completions: current.completions.map((entry) =>
            entry.habitId === habitId && entry.date === today ? result.completion : entry,
          ),
        }));
        persistLocalOnly(projectData(useHabitQuestStore.getState()));
        return;
      }

      useHabitQuestStore.setState((current) => {
        const reverted = current.completions.map((entry) =>
          entry.id === completionId && entry.reflection === reflection
            ? { ...entry, reflection: undefined }
            : entry,
        );
        const next = { ...current, completions: reverted };
        persistLocalOnly(projectData(next));
        return {
          ...next,
          ...pushWarningState(
            current,
            "Reflection not saved",
            result.status === "unauthenticated"
              ? "Sign in again to keep that note."
              : result.error,
          ),
        };
      });
    })();
  },
  adjustTodayProgress: (habitId, input) => {
    const state = get();
    const today = getTodayDateKey();
    const snapshot = projectData(state);
    const current = snapshot.dayProgress?.find((entry) => entry.habitId === habitId && entry.date === today);
    const operationId = nextOperationId(current?.operationIds, createId("op"));
    const mutation = applyDayProgress(snapshot, habitId, today, {
      ...input,
      operationId,
      expectedRevision: current?.revision,
    });
    if (!mutation.ok) {
      return mutation;
    }
    const seq = nextHabitMutationSeq(habitId);
    const optimistic = persistLocalOnly(resolveGameState(mutation.data).data);
    set((currentState) => ({ ...currentState, ...optimistic }));
    if (!get().authUser) {
      return { ok: true };
    }
    void finishMeasuredSync(
      habitId,
      seq,
      snapshot,
      "Progress was not saved",
      () => progressHabitRequest(habitId, {
        dateKey: today,
        op: input.op,
        amount: input.amount,
        operationId,
        expectedRevision: current?.revision,
        confirm: input.confirm ?? null,
      }),
      set,
      get,
    );
    return { ok: true };
  },
  upgradeTodayFinish: (habitId) => {
    const state = get();
    const today = getTodayDateKey();
    const snapshot = projectData(state);
    const mutation = applyUpgradeMinimumToFull(snapshot, habitId, today);
    if (!mutation.ok) {
      return mutation;
    }
    const seq = nextHabitMutationSeq(habitId);
    const optimistic = persistLocalOnly(resolveGameState(mutation.data).data);
    set((currentState) => ({ ...currentState, ...optimistic }));
    if (!get().authUser) {
      return { ok: true };
    }
    void finishMeasuredSync(
      habitId,
      seq,
      snapshot,
      "Upgrade was not saved",
      () => upgradeHabitRequest(habitId, today),
      set,
      get,
    );
    return { ok: true };
  },
  finishTodayTarget: (habitId) => {
    const state = get();
    if (state.pendingHabitIds.includes(habitId)) {
      return { ok: false, error: "That habit is still saving." };
    }
    const today = getTodayDateKey();
    const snapshot = projectData(state);
    const current = snapshot.dayProgress?.find((entry) => entry.habitId === habitId && entry.date === today);
    const operationId = nextOperationId(current?.operationIds, createId("op"));
    const mutation = applyFinishTarget(snapshot, habitId, today, {
      operationId,
      expectedRevision: current?.revision,
    });
    if (!mutation.ok) {
      return { ok: false, error: mutation.error };
    }
    const seq = nextHabitMutationSeq(habitId);
    const optimisticResolution = resolveGameState(mutation.data);
    const optimisticPersisted = persistLocalOnly(optimisticResolution.data);
    set((currentState) => ({
      ...mergeTransientState(currentState, {
        ...optimisticResolution,
        data: optimisticPersisted,
        floatingRewards: currencyFloats(snapshot, optimisticPersisted),
        celebrations: summarizeCelebrations([
          ...liveBeats(snapshot, optimisticPersisted),
          ...optimisticResolution.celebrations,
        ]),
      }),
      ...(get().authUser ? withHabitPending(currentState, habitId, "complete") : {}),
    }));
    if (!get().authUser) {
      return { ok: true };
    }
    void finishTargetRequest(habitId, {
      dateKey: today,
      operationId,
      expectedRevision: current?.revision,
    })
      .then((result) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        if (result.status !== "ok" || !result.completion) {
          const restored = persistLocalOnly(snapshot);
          set((currentState) => ({
            ...currentState,
            ...restored,
            ...withoutHabitPending(currentState, habitId),
            ...pushWarningState(
              currentState,
              "Finish was not saved",
              result.status === "unauthenticated"
                ? "Sign in again to sync this change."
                : result.status === "error"
                  ? result.error
                  : "Finish was not saved.",
            ),
          }));
          return;
        }
        const progressed = persistLocalOnly(mergeAuthoritativeProgress(projectData(get()), {
          status: "ok",
          dayProgress: result.dayProgress ?? [],
          activeTimer: result.activeTimer ?? null,
        }));
        set((currentState) => ({ ...currentState, ...progressed }));
        applyHabitCompleteSuccess(habitId, result);
      })
      .catch((error) => {
        if (!isCurrentHabitMutation(habitId, seq)) {
          return;
        }
        const restored = persistLocalOnly(snapshot);
        set((currentState) => ({
          ...currentState,
          ...restored,
          ...withoutHabitPending(currentState, habitId),
          ...pushWarningState(
            currentState,
            "Finish was not saved",
            error instanceof Error ? error.message : "Network error while finishing.",
          ),
        }));
      });
    return { ok: true };
  },
  createPersonalChallenge: async (draft) => {
    const snapshot = projectData(get());
    const withId = { ...draft, id: draft.id ?? createId("pc") };
    const mutation = applyCreatePersonalChallenge(snapshot, withId, new Date().toISOString(), getTodayDateKey());
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Couldn’t create challenge", mutation.error),
      }));
      return mutation;
    }
    const persisted = persistLocalOnly(mutation.data);
    set((current) => ({ ...current, ...persisted }));
    if (!get().authUser) {
      return { ok: true };
    }
    const result = await createPersonalChallengeRequest(withId);
    if (!result.ok) {
      const rolled = persistLocalOnly(snapshot);
      set((current) => ({
        ...current,
        ...rolled,
        ...pushWarningState(current, "Couldn’t create challenge", result.error),
      }));
      return result;
    }
    const next = persistLocalOnly({ ...projectData(get()), personalChallenges: result.challenges });
    set((current) => ({ ...current, ...next }));
    return { ok: true };
  },
  updatePersonalChallenge: async (challengeId, draft) => {
    const snapshot = projectData(get());
    const mutation = applyEditPersonalChallenge(
      snapshot,
      challengeId,
      draft,
      new Date().toISOString(),
      getTodayDateKey(),
    );
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Couldn’t update challenge", mutation.error),
      }));
      return mutation;
    }
    const persisted = persistLocalOnly(mutation.data);
    set((current) => ({ ...current, ...persisted }));
    if (!get().authUser) {
      return { ok: true };
    }
    const result = await updatePersonalChallengeRequest(challengeId, draft);
    if (!result.ok) {
      const rolled = persistLocalOnly(snapshot);
      set((current) => ({
        ...current,
        ...rolled,
        ...pushWarningState(current, "Couldn’t update challenge", result.error),
      }));
      return result;
    }
    const next = persistLocalOnly({ ...projectData(get()), personalChallenges: result.challenges });
    set((current) => ({ ...current, ...next }));
    return { ok: true };
  },
  cancelPersonalChallenge: async (challengeId, expectedRevision) => {
    const snapshot = projectData(get());
    const mutation = applyCancelPersonalChallenge(
      snapshot,
      challengeId,
      new Date().toISOString(),
      getTodayDateKey(),
      expectedRevision,
    );
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Couldn’t cancel challenge", mutation.error),
      }));
      return mutation;
    }
    const persisted = persistLocalOnly(mutation.data);
    set((current) => ({ ...current, ...persisted }));
    if (!get().authUser) {
      return { ok: true };
    }
    const result = await cancelPersonalChallengeRequest(challengeId, expectedRevision);
    if (!result.ok) {
      const rolled = persistLocalOnly(snapshot);
      set((current) => ({
        ...current,
        ...rolled,
        ...pushWarningState(current, "Couldn’t cancel challenge", result.error),
      }));
      return result;
    }
    const next = persistLocalOnly({ ...projectData(get()), personalChallenges: result.challenges });
    set((current) => ({ ...current, ...next }));
    return { ok: true };
  },
  refreshPersonalChallenges: async () => {
    if (!get().authUser) {
      const settled = settlePersonalChallenges(projectData(get()), getTodayDateKey(), new Date().toISOString());
      if (settled.changed) {
        const persisted = persistLocalOnly(settled.data);
        set((current) => ({ ...current, ...persisted }));
      }
      return;
    }
    const result = await listPersonalChallengesRequest();
    if (!result.ok) {
      return;
    }
    const next = persistLocalOnly({ ...projectData(get()), personalChallenges: result.challenges });
    set((current) => ({ ...current, ...next }));
  },
  runTimer: (habitId, action) => {
    const state = get();
    const today = getTodayDateKey();
    const snapshot = projectData(state);
    const progress = snapshot.dayProgress?.find((entry) => entry.habitId === habitId && entry.date === today);
    const operationId = nextOperationId(progress?.operationIds, createId("op"));
    const now = new Date().toISOString();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const command: TimerCommand =
      action.type === "start"
        ? { type: "start", habitId, now, replace: action.replace, timeZone }
        : action.type === "pause"
          ? { type: "pause", now }
          : action.type === "resume"
            ? { type: "resume", now }
            : action.type === "stop"
              ? { type: "stop", now, operationId }
              : { type: "cancel" };
    const mutation = applyTimerCommand(snapshot, today, command);
    if (!mutation.ok) {
      return mutation;
    }
    const seq = nextHabitMutationSeq(habitId);
    const optimistic = persistLocalOnly(resolveGameState(mutation.data).data);
    set((currentState) => ({ ...currentState, ...optimistic }));
    if (!get().authUser) {
      return { ok: true };
    }
    void finishMeasuredSync(
      habitId,
      seq,
      snapshot,
      "Timer was not saved",
      () => timerHabitRequest(habitId, {
        dateKey: today,
        type: action.type,
        operationId,
        replace: action.replace,
      }),
      set,
      get,
    );
    return { ok: true };
  },
  claimChallengeReward: (challengeId) => {
    const state = get();
    const pendingKey = `challenge:${challengeId}`;
    if (state.pendingClaimIds.includes(pendingKey)) {
      return;
    }
    const snapshot = projectData(state);
    const mutation = applyClaimChallengeReward(snapshot, challengeId);
    if (!mutation.ok) {
      return;
    }

    const seqKey = `challenge:${challengeId}`;
    const seq = nextShopMutationSeq(seqKey);
    const resolution = resolveGameState(withLiveHabitMembership(mutation.data));
    const persisted = persistLocalOnly(resolution.data);

    set((current) => ({
      ...mergeTransientState(current, {
        ...resolution,
        data: persisted,
        floatingRewards: currencyFloats(snapshot, persisted),
        celebrations: compactCelebrations([
          ...mutation.celebrations,
          ...resolution.celebrations,
        ]),
      }),
      pendingClaimIds: [...current.pendingClaimIds, pendingKey],
    }));

    void runClaimAgainstCloud(
      snapshot,
      pendingKey,
      seqKey,
      seq,
      () => claimChallengeRewardRequest(challengeId),
      (result) => {
        set((current) => {
          const nextData = persistLocalOnly({
            ...projectData(current),
            wallet: result.wallet,
            userProgress: result.userProgress,
            challenges: result.challenges ?? current.challenges,
            shopItems: result.shopItems ?? current.shopItems,
          });
          return {
            ...current,
            ...nextData,
            pendingClaimIds: current.pendingClaimIds.filter((id) => id !== pendingKey),
          };
        });
      },
    );
  },
  claimQuestArcReward: (arcId) => {
    const state = get();
    const pendingKey = `quest:${arcId}`;
    if (state.pendingClaimIds.includes(pendingKey)) {
      return;
    }
    const snapshot = projectData(state);
    const mutation = applyClaimQuestArcReward(snapshot, arcId);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Claim blocked", mutation.error),
      }));
      return;
    }

    const arc = mutation.data.questArcs.find((entry) => entry.id === arcId);
    const seqKey = `quest:${arcId}`;
    const seq = nextShopMutationSeq(seqKey);
    const resolution = resolveGameState(mutation.data);
    const persisted = persistLocalOnly(resolution.data);

    set((current) => ({
      ...mergeTransientState(current, {
        ...resolution,
        data: persisted,
        floatingRewards: currencyFloats(snapshot, persisted),
        celebrations: compactCelebrations([
          createCelebration(
            "quest-chapter",
            arc?.title ?? "Quest chapter",
            "Chapter complete.",
          ),
          ...mutation.celebrations,
          ...resolution.celebrations,
        ]),
      }),
      pendingClaimIds: [...current.pendingClaimIds, pendingKey],
    }));

    void runClaimAgainstCloud(
      snapshot,
      pendingKey,
      seqKey,
      seq,
      () => claimQuestArcRewardRequest(arcId),
      (result) => {
        set((current) => {
          const nextData = persistLocalOnly({
            ...projectData(current),
            wallet: result.wallet,
            userProgress: result.userProgress,
            questArcs: result.questArcs ?? current.questArcs,
            shopItems: result.shopItems ?? current.shopItems,
          });
          return {
            ...current,
            ...nextData,
            pendingClaimIds: current.pendingClaimIds.filter((id) => id !== pendingKey),
          };
        });
      },
    );
  },
  claimSeasonPassLevel: (level) => {
    const state = get();
    const pendingKey = `season:${level}`;
    if (state.pendingClaimIds.includes(pendingKey)) {
      return;
    }
    const snapshot = projectData(state);
    const mutation = applyClaimSeasonPassLevel(snapshot, level);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Claim blocked", mutation.error),
      }));
      return;
    }

    const reward = mutation.data.seasonPass.rewards.find((entry) => entry.level === level);
    const seqKey = `season:${level}`;
    const seq = nextShopMutationSeq(seqKey);
    const resolution = resolveGameState(mutation.data);
    const persisted = persistLocalOnly(resolution.data);

    set((current) => ({
      ...mergeTransientState(current, {
        ...resolution,
        data: persisted,
        floatingRewards: currencyFloats(snapshot, persisted),
        celebrations: compactCelebrations([
          createCelebration(
            "season-level",
            `Season reward · Lv ${level}`,
            reward?.label ?? "Season reward claimed.",
          ),
          ...mutation.celebrations,
          ...resolution.celebrations,
        ]),
      }),
      pendingClaimIds: [...current.pendingClaimIds, pendingKey],
    }));

    void runClaimAgainstCloud(
      snapshot,
      pendingKey,
      seqKey,
      seq,
      () => claimSeasonPassLevelRequest(level),
      (result) => {
        set((current) => {
          const nextData = persistLocalOnly({
            ...projectData(current),
            wallet: result.wallet,
            userProgress: result.userProgress,
            seasonPass: result.seasonPass ?? current.seasonPass,
            rewardSystems: result.rewardSystems ?? current.rewardSystems,
            shopItems: result.shopItems ?? current.shopItems,
          });
          return {
            ...current,
            ...nextData,
            pendingClaimIds: current.pendingClaimIds.filter((id) => id !== pendingKey),
          };
        });
      },
    );
  },
  claimAllRewards: (kinds) => {
    const state = get();
    const snapshot = projectData(state);
    const claimables = listClaimableRewards(snapshot).filter(
      (item) => !kinds?.length || kinds.includes(item.kind),
    );
    if (!claimables.length) {
      return;
    }

    const pendingKeys = claimables.map((item) => item.id);
    if (
      state.pendingClaimIds.includes("claim-all") ||
      pendingKeys.some((key) => state.pendingClaimIds.includes(key))
    ) {
      return;
    }

    const mutation = applyClaimAllRewards(snapshot, kinds);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Claim blocked", mutation.error),
      }));
      return;
    }

    const seqKey = kinds?.length ? `claim-all:${kinds.join(",")}` : "claim-all";
    const seq = nextShopMutationSeq(seqKey);
    const resolution = resolveGameState(withLiveHabitMembership(mutation.data));
    const persisted = persistLocalOnly(resolution.data);

    const seasonCount = claimables.filter((item) => item.kind === "season").length;

    set((current) => ({
      ...mergeTransientState(current, {
        ...resolution,
        data: persisted,
        floatingRewards: currencyFloats(snapshot, persisted),
        celebrations: compactCelebrations([
          seasonCount > 1
            ? createCelebration(
                "season-level",
                `Claimed ${seasonCount} season rewards`,
                "Season track blessings gathered.",
              )
            : claimables.length > 1
              ? createCelebration(
                  "quest-chapter",
                  `Claimed ${claimables.length} rewards`,
                  "All waiting blessings gathered.",
                )
              : null,
          ...mutation.celebrations,
          ...resolution.celebrations,
        ]),
      }),
      pendingClaimIds: [...current.pendingClaimIds, "claim-all", ...pendingKeys],
    }));

    void runClaimAgainstCloud(
      snapshot,
      ["claim-all", ...pendingKeys],
      seqKey,
      seq,
      () => claimAllRewardsRequest(kinds),
      (result) => {
        set((current) => {
          const nextData = persistLocalOnly({
            ...projectData(current),
            wallet: result.wallet,
            userProgress: result.userProgress,
            challenges: result.challenges ?? current.challenges,
            questArcs: result.questArcs ?? current.questArcs,
            seasonPass: result.seasonPass ?? current.seasonPass,
            rewardSystems: result.rewardSystems ?? current.rewardSystems,
            shopItems: result.shopItems ?? current.shopItems,
          });
          const clearKeys = new Set(["claim-all", ...pendingKeys]);
          return {
            ...current,
            ...nextData,
            pendingClaimIds: current.pendingClaimIds.filter((id) => !clearKeys.has(id)),
          };
        });
      },
    );
  },
  buyStreakFreeze: () => {
    const state = get();
    const pendingKey = "streak-freeze";
    if (state.pendingClaimIds.includes(pendingKey)) {
      return;
    }
    const snapshot = projectData(state);
    const mutation = applyBuyStreakFreeze(snapshot);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Purchase blocked", mutation.error),
      }));
      return;
    }

    const seqKey = "streak-freeze";
    const seq = nextShopMutationSeq(seqKey);
    const resolution = resolveGameState(withLiveHabitMembership(mutation.data));
    const persisted = persistLocalOnly(resolution.data);
    set((current) => ({
      ...mergeTransientState(current, {
        ...resolution,
        data: persisted,
        floatingRewards: [],
        celebrations: [],
      }),
      pendingClaimIds: [...current.pendingClaimIds, pendingKey],
    }));

    void runClaimAgainstCloud(
      snapshot,
      pendingKey,
      seqKey,
      seq,
      () => buyStreakFreezeRequest(),
      (result) => {
        const confirmed = resolveGameState(
          withLiveHabitMembership({
            ...mutation.data,
            wallet: result.wallet,
            rewardSystems: result.rewardSystems ?? mutation.data.rewardSystems,
          }),
        );
        const nextData = persistLocalOnly(confirmed.data);
        set((current) => ({
          ...mergeTransientState(current, { ...confirmed, data: nextData }),
          pendingClaimIds: current.pendingClaimIds.filter((id) => id !== pendingKey),
        }));
      },
    );
  },
  purchaseShopItem: (itemId) => {
    const state = get();
    if (state.pendingShopItemIds.includes(itemId)) {
      return;
    }

    const snapshot = projectData(state);
    const mutation = applyPurchaseShopItem(snapshot, itemId);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Purchase blocked", mutation.error),
      }));
      return;
    }

    const item = snapshot.shopItems.find((entry) => entry.id === itemId);
    const purchased = createCelebration(
      "shop",
      item?.name ?? "Item purchased",
      item?.description ?? "",
      item?.id,
    );

    if (!get().authUser) {
      const resolution = resolveGameState(withLiveHabitMembership(mutation.data));
      const persisted = persistLocalOnly(resolution.data);
      set((current) => ({
        ...mergeTransientState(current, {
          ...resolution,
          data: persisted,
          celebrations: compactCelebrations([purchased, ...resolution.celebrations]),
        }),
      }));
      return;
    }

    const seq = nextShopMutationSeq(itemId);
    set((current) => ({
      ...current,
      pendingShopItemIds: [...current.pendingShopItemIds, itemId],
    }));

    void purchaseShopItemRequest(itemId)
      .then((result) => {
        if (!isCurrentShopMutation(itemId, seq)) {
          return;
        }

        if (result.status !== "ok") {
          set((current) => ({
            ...current,
            pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== itemId),
            ...pushWarningState(
              current,
              "Purchase failed",
              result.status === "unauthenticated"
                ? "Sign in again to save purchases."
                : result.error,
            ),
          }));
          return;
        }

        const resolution = resolveGameState(
          withLiveHabitMembership({
            ...mutation.data,
            shopItems: mutation.data.shopItems.map((entry) =>
              entry.id === result.itemId ? { ...entry, owned: true } : entry,
            ),
            wallet: result.wallet,
          }),
        );
        const persisted = persistLocalOnly(resolution.data);

        set((current) => ({
          ...mergeTransientState(current, {
            ...resolution,
            data: persisted,
            celebrations: compactCelebrations([purchased, ...resolution.celebrations]),
          }),
          pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== itemId),
        }));
      })
      .catch((error) => {
        if (!isCurrentShopMutation(itemId, seq)) {
          return;
        }
        set((current) => ({
          ...current,
          pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== itemId),
          ...pushWarningState(
            current,
            "Purchase failed",
            error instanceof Error ? error.message : "Network error while purchasing.",
          ),
        }));
      });
  },
  equipShopItem: (itemId) => {
    const state = get();
    if (state.pendingShopItemIds.includes(itemId)) {
      return;
    }

    const snapshot = projectData(state);
    const mutation = applyEquipShopItem(snapshot, itemId);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Equip blocked", mutation.error),
      }));
      return;
    }

    if (!get().authUser) {
      const persisted = persistLocalOnly(withLiveHabitMembership(mutation.data));
      set((current) => ({
        ...current,
        ...persisted,
      }));
      return;
    }

    const seq = nextShopMutationSeq(itemId);
    set((current) => ({
      ...current,
      pendingShopItemIds: [...current.pendingShopItemIds, itemId],
    }));

    void equipShopItemRequest(itemId)
      .then((result) => {
        if (!isCurrentShopMutation(itemId, seq)) {
          return;
        }

        if (result.status !== "ok") {
          set((current) => ({
            ...current,
            pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== itemId),
            ...pushWarningState(
              current,
              "Equip failed",
              result.status === "unauthenticated"
                ? "Sign in again to save equipment."
                : result.error,
            ),
          }));
          return;
        }

        const persisted = persistLocalOnly(
          withLiveHabitMembership({
            ...mutation.data,
            equippedItems: result.equippedItems,
          }),
        );

        set((current) => ({
          ...current,
          ...persisted,
          pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== itemId),
        }));
      })
      .catch((error) => {
        if (!isCurrentShopMutation(itemId, seq)) {
          return;
        }
        set((current) => ({
          ...current,
          pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== itemId),
          ...pushWarningState(
            current,
            "Equip failed",
            error instanceof Error ? error.message : "Network error while equipping.",
          ),
        }));
      });
  },
  unequipShopItem: (category) => {
    const state = get();
    const pendingKey = `unequip:${category}`;
    if (state.pendingShopItemIds.includes(pendingKey)) {
      return;
    }

    const snapshot = projectData(state);
    const mutation = applyUnequipShopItem(snapshot, category);
    if (!mutation.ok) {
      set((current) => ({
        ...current,
        ...pushWarningState(current, "Unequip blocked", mutation.error),
      }));
      return;
    }

    const seq = nextShopMutationSeq(pendingKey);
    if (!get().authUser) {
      const persisted = persistLocalOnly(withLiveHabitMembership(mutation.data));
      set((current) => ({
        ...current,
        ...persisted,
      }));
      return;
    }

    set((current) => ({
      ...current,
      pendingShopItemIds: [...current.pendingShopItemIds, pendingKey],
    }));

    void unequipShopItemRequest(category)
      .then((result) => {
        if (!isCurrentShopMutation(pendingKey, seq)) {
          return;
        }

        if (result.status !== "ok") {
          set((current) => ({
            ...current,
            pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== pendingKey),
            ...pushWarningState(
              current,
              "Unequip failed",
              result.status === "unauthenticated"
                ? "Sign in again to save equipment."
                : result.error,
            ),
          }));
          return;
        }

        const persisted = persistLocalOnly(
          withLiveHabitMembership({
            ...mutation.data,
            equippedItems: result.equippedItems,
          }),
        );

        set((current) => ({
          ...current,
          ...persisted,
          pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== pendingKey),
        }));
      })
      .catch((error) => {
        if (!isCurrentShopMutation(pendingKey, seq)) {
          return;
        }
        set((current) => ({
          ...current,
          pendingShopItemIds: current.pendingShopItemIds.filter((id) => id !== pendingKey),
          ...pushWarningState(
            current,
            "Unequip failed",
            error instanceof Error ? error.message : "Network error while unequipping.",
          ),
        }));
      });
  },
  updateSettings: (patch) => {
    const state = get();
    const snapshot = projectData(state);
    const mutation = applyUpdateSettings(snapshot, patch);
    const persisted = persistLocalOnly(withLiveHabitMembership(mutation.data));

    set((current) => ({
      ...current,
      ...persisted,
    }));

    if (!get().authUser) {
      return;
    }

    void updateSettingsRequest(patch).then((result) => {
      if (result.status !== "ok") {
        const rolledBack = persistLocalOnly(snapshot);
        set((current) => ({
          ...current,
          ...rolledBack,
          ...pushWarningState(
            { ...current, ...rolledBack } as HabitQuestStore,
            "Settings sync failed",
            result.status === "unauthenticated"
              ? "Sign in again to save settings."
              : result.error,
          ),
        }));
        return;
      }
      set((current) => {
        const nextData = persistLocalOnly({
          ...projectData(current),
          settings: result.settings,
        });
        return { ...current, ...nextData };
      });
    });
  },
  devSetSpendableCoins: (totalCoins) => {
    if (process.env.NODE_ENV !== "development") {
      return;
    }

    const state = get();
    const nextCoins = Math.max(0, Math.floor(totalCoins));
    const earned = Math.max(state.wallet.lifetimeCoinsEarned, nextCoins);
    const spent = Math.max(0, earned - nextCoins);
    const nextData = persistLocalOnly({
      ...projectData(state),
      wallet: {
        ...state.wallet,
        totalCoins: nextCoins,
        lifetimeCoinsEarned: earned,
        lifetimeCoinsSpent: spent,
      },
    });
    set((current) => ({
      ...current,
      ...nextData,
    }));
  },
  completeOnboarding: (displayName, starterKeys) => {
    const state = get();
    const snapshot = projectData(state);
    const chosen = starterKeys ? selectStarterHabits(snapshot, starterKeys) : snapshot;
    const mutation = applyCompleteOnboarding(chosen, displayName);

    const applyWelcome = (data: HabitQuestData) => {
      const persisted = persistLocalOnly(withLiveHabitMembership(data));
      set((current) => ({
        ...current,
        ...persisted,
        ...enqueueCelebrations(current, [
          createCelebration(
            "unlock",
            "Welcome, traveler",
            `The path opens for ${mutation.settings.displayName}.`,
          ),
        ]),
      }));
    };

    if (!state.authUser) {
      applyWelcome(mutation.data);
      return Promise.resolve(true);
    }

    return completeOnboardingRequest(displayName, starterKeys).then((result) => {
      if (result.status !== "ok") {
        const rolledBack = persistLocalOnly(snapshot);
        set((current) => ({
          ...current,
          ...rolledBack,
          ...pushWarningState(
            { ...current, ...rolledBack } as HabitQuestStore,
            "Onboarding sync failed",
            result.status === "unauthenticated"
              ? "Sign in again to finish onboarding."
              : result.error,
          ),
        }));
        return false;
      }
      applyWelcome({
        ...mutation.data,
        habits: result.habits ?? mutation.data.habits,
        settings: result.settings,
      });
      return true;
    });
  },
  dismissToast: (toastId) => {
    set((state) => ({
      rewardToasts: state.rewardToasts.filter((toast) => toast.id !== toastId),
    }));
  },
  dismissFloatingReward: (rewardId) => {
    set((state) => ({
      floatingRewards: state.floatingRewards.filter((reward) => reward.id !== rewardId),
    }));
  },
  dismissCelebration: () => {
    set((state) => {
      const [next, ...rest] = state.celebrationQueue;
      return {
        celebration: next ?? null,
        celebrationQueue: rest,
      };
    });
  },
  dismissSettlementRecap: () => {
    set((state) => {
      const throughDate = state.settlementRecap?.throughDate ?? null;
      if (throughDate) {
        markSettlementRecapSeen(throughDate);
      }
      return {
        settlementRecap: null,
        dismissedSettlementThroughDate: throughDate ?? state.dismissedSettlementThroughDate,
      };
    });
  },
}));
