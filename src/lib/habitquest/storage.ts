import {
  AUTH_CACHE_KEY,
  DEFAULT_SETTINGS,
  GUEST_PLAY_KEY,
  SAVE_VERSION,
  STORAGE_KEY,
} from "~/lib/habitquest/constants";
import { normalizeHabitRecord } from "~/lib/habitquest/habit-loop";
import { mergePersonalChallengeLists, normalizeCompletionRecord, normalizePersonalChallenges } from "@habitquest/shared";
import {
  ensureStarterCosmetics,
  isStarterCosmetic,
  type HabitQuestCatalog,
} from "~/lib/habitquest/catalog";
import { createSeedData } from "~/lib/habitquest/seed";
import { mergeRewardFreezeState } from "~/lib/habitquest/rewards";
import { getTodayDateKey } from "~/lib/habitquest/utils";
import type { AuthUser } from "~/lib/auth/session-types";
import type {
  Achievement,
  Challenge,
  HabitQuestData,
  LevelUnlock,
  QuestArc,
  ShopItem,
  UserSettings,
} from "~/types/habitquest";

function isBrowser() {
  return typeof window !== "undefined";
}

function mergeAchievements(
  saved: Array<Partial<Achievement> & { key: string }> | undefined,
  fallback: HabitQuestData["achievements"],
): Achievement[] {
  if (!saved?.length) {
    return fallback;
  }

  const savedByKey = new Map(saved.map((achievement) => [achievement.key, achievement]));

  return fallback.map((seedAchievement) => {
    const existing = savedByKey.get(seedAchievement.key);
    if (!existing) {
      return seedAchievement;
    }

    return {
      ...seedAchievement,
      ...existing,
      key: seedAchievement.key,
      reward: {
        ...seedAchievement.reward,
        ...(existing.reward ?? {}),
      },
    };
  });
}

function mergeChallenges(
  saved: HabitQuestData["challenges"] | undefined,
  fallback: HabitQuestData["challenges"],
): Challenge[] {
  if (!saved?.length) {
    return fallback;
  }

  const savedByPeriod = new Map(
    saved.map((challenge) => [`${challenge.key}:${challenge.startsAt}`, challenge]),
  );

  const merged = [...savedByPeriod.values()].map((existing) => {
    const seedChallenge = fallback.find((challenge) => challenge.key === existing.key);
    if (!seedChallenge) {
      return existing;
    }
    return {
      ...seedChallenge,
      ...existing,
      reward: {
        ...seedChallenge.reward,
        ...(existing.reward ?? {}),
      },
    };
  });

  for (const seedChallenge of fallback) {
    if (!merged.some((challenge) => challenge.key === seedChallenge.key)) {
      merged.push(seedChallenge);
    }
  }

  return merged;
}

function mergeShopItems(
  saved: Array<Partial<ShopItem> & { id: string }> | undefined,
  fallback: HabitQuestData["shopItems"],
): ShopItem[] {
  if (!saved?.length) {
    return fallback;
  }

  const savedById = new Map(saved.map((item) => [item.id, item]));

  return fallback.map((seedItem) => {
    const existing = savedById.get(seedItem.id);
    if (!existing) {
      return seedItem;
    }

    return {
      ...seedItem,
      ...existing,
      id: seedItem.id,
      owned: Boolean(existing.owned) || seedItem.owned,
      // Catalog owns visual tokens; saves only own ownership/equip state.
      themeVars: seedItem.themeVars ?? existing.themeVars,
      name: seedItem.name,
      description: seedItem.description,
      preview: seedItem.preview,
      price: seedItem.price,
      rarity: seedItem.rarity,
      requiredLevel: seedItem.requiredLevel,
      requiredFeature: seedItem.requiredFeature,
      exclusive: seedItem.exclusive,
      category: seedItem.category,
    };
  });
}

function mergeLevelUnlocks(
  saved: Array<Partial<LevelUnlock> & { feature: LevelUnlock["feature"] }> | undefined,
  fallback: HabitQuestData["levelUnlocks"],
): LevelUnlock[] {
  if (!saved?.length) {
    return fallback;
  }

  const savedByFeature = new Map(saved.map((unlock) => [unlock.feature, unlock]));

  return fallback.map((seedUnlock) => {
    const existing = savedByFeature.get(seedUnlock.feature);
    if (!existing) {
      return seedUnlock;
    }

    return {
      ...seedUnlock,
      id: existing.id ?? seedUnlock.id,
      unlocked: Boolean(existing.unlocked),
      unlockedAt: existing.unlockedAt ?? null,
    };
  });
}

function mergeQuestArcs(
  saved: Array<Partial<QuestArc> & { key: string }> | undefined,
  fallback: HabitQuestData["questArcs"],
): QuestArc[] {
  if (!saved?.length) {
    return fallback;
  }

  const savedByKey = new Map(saved.map((arc) => [arc.key, arc]));

  return fallback.map((seedArc) => {
    const existing = savedByKey.get(seedArc.key);
    if (!existing) {
      return seedArc;
    }

    return {
      ...seedArc,
      ...existing,
      key: seedArc.key,
      reward: {
        ...seedArc.reward,
        ...(existing.reward ?? {}),
      },
    };
  });
}

function mergeSettings(
  saved: Partial<UserSettings> | undefined,
  options: { legacySave?: boolean } = {},
): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...(saved ?? {}),
    displayName: saved?.displayName?.trim() ?? DEFAULT_SETTINGS.displayName,
    reminderTime: DEFAULT_SETTINGS.reminderTime,
    onboardingCompleted:
      saved?.onboardingCompleted ??
      (options.legacySave ? true : DEFAULT_SETTINGS.onboardingCompleted),
  };
}

function buildFallback(catalog?: HabitQuestCatalog): HabitQuestData {
  const fallback = createSeedData();
  if (!catalog) {
    return fallback;
  }

  return {
    ...fallback,
    shopItems: catalog.shopItems,
    achievements: catalog.achievements,
    challenges: catalog.challenges,
    levelUnlocks: catalog.levelUnlocks,
    questArcs: catalog.questArcs,
    seasonPass: {
      ...fallback.seasonPass,
      rewards: catalog.seasonRewards.length
        ? catalog.seasonRewards
        : fallback.seasonPass.rewards,
    },
  };
}

export function normalizeHabitQuestData(
  parsed: Partial<HabitQuestData> | null,
  catalog?: HabitQuestCatalog,
): HabitQuestData {
  const fallback = buildFallback(catalog);

  if (!parsed) {
    return ensureStarterCosmetics(fallback);
  }

  const legacySave = parsed.settings === undefined;

  return ensureStarterCosmetics({
    version: SAVE_VERSION,
    habits: (parsed.habits ?? fallback.habits).map((habit) =>
      normalizeHabitRecord(habit as Parameters<typeof normalizeHabitRecord>[0]),
    ),
    completions: (parsed.completions ?? fallback.completions).map((completion) =>
      normalizeCompletionRecord(completion),
    ),
    achievements: mergeAchievements(parsed.achievements, fallback.achievements),
    challenges: mergeChallenges(parsed.challenges, fallback.challenges),
    shopItems: mergeShopItems(parsed.shopItems, fallback.shopItems),
    equippedItems: {
      ...fallback.equippedItems,
      ...(parsed.equippedItems ?? {}),
    },
    wallet: {
      ...fallback.wallet,
      ...(parsed.wallet ?? {}),
    },
    dailyRewards: {
      ...fallback.dailyRewards,
      ...(parsed.dailyRewards ?? {}),
    },
    levelUnlocks: mergeLevelUnlocks(parsed.levelUnlocks, fallback.levelUnlocks),
    userProgress: {
      ...fallback.userProgress,
      ...(parsed.userProgress ?? {}),
      expHistory: parsed.userProgress?.expHistory ?? fallback.userProgress.expHistory,
    },
    settings: mergeSettings(parsed.settings, { legacySave }),
    rewardSystems: {
      ...fallback.rewardSystems,
      streakFreezes:
        parsed.rewardSystems?.streakFreezes ?? fallback.rewardSystems.streakFreezes,
      streakShieldDates:
        parsed.rewardSystems?.streakShieldDates ?? fallback.rewardSystems.streakShieldDates,
      lastFreezeUsedDate:
        parsed.rewardSystems?.lastFreezeUsedDate ?? fallback.rewardSystems.lastFreezeUsedDate,
      lastComebackDate:
        parsed.rewardSystems?.lastComebackDate ?? fallback.rewardSystems.lastComebackDate,
      todayCombo: parsed.rewardSystems?.todayCombo ?? fallback.rewardSystems.todayCombo,
      comboDate: parsed.rewardSystems?.comboDate ?? fallback.rewardSystems.comboDate,
      progressSettledThroughDate:
        parsed.rewardSystems?.progressSettledThroughDate ??
        fallback.rewardSystems.progressSettledThroughDate ??
        null,
      seasonPassCompletions:
        parsed.rewardSystems?.seasonPassCompletions ??
        fallback.rewardSystems.seasonPassCompletions,
    },
    questArcs: mergeQuestArcs(parsed.questArcs, fallback.questArcs),
    dayProgress: Array.isArray(parsed.dayProgress) ? parsed.dayProgress : [],
    activeTimer: parsed.activeTimer ?? null,
    personalChallenges: normalizePersonalChallenges(parsed.personalChallenges),
    seasonPass: {
      ...fallback.seasonPass,
      ...(parsed.seasonPass ?? {}),
      // Prefer catalog track so L2–L30 rewrites land without waiting on a full resave.
      rewards: fallback.seasonPass.rewards.length
        ? fallback.seasonPass.rewards
        : (parsed.seasonPass?.rewards ?? []),
      claimedLevels:
        parsed.seasonPass?.claimedLevels ?? fallback.seasonPass.claimedLevels,
    },
  });
}

function pickLaterDateKey(a: string | null | undefined, b: string | null | undefined) {
  if (!a) {
    return b ?? null;
  }
  if (!b) {
    return a;
  }
  return a >= b ? a : b;
}

/**
 * When cloud pull races ahead of a focused write, the browser cache may still
 * hold newer clears / undos / purchases. Merge carefully — today's pending
 * clears prefer the local set so undos stick.
 */
export function mergeCloudSaveWithLocalDraft(
  cloud: HabitQuestData,
  local: HabitQuestData | null,
  today = getTodayDateKey(),
): { data: HabitQuestData; shouldPush: boolean } {
  if (!local) {
    return { data: cloud, shouldPush: false };
  }

  const measured = mergeMeasuredActivity(cloud, local);
  const personal = mergePersonalChallengeLists(cloud.personalChallenges, local.personalChallenges);
  const deliver = (data: HabitQuestData, shouldPush: boolean) => ({
    data: {
      ...data,
      dayProgress: measured.rows,
      activeTimer: measured.timer,
      ...((cloud.personalChallenges?.length ?? 0) > 0 || (local.personalChallenges?.length ?? 0) > 0
        ? { personalChallenges: personal.rows }
        : {}),
    },
    shouldPush: shouldPush || measured.changed || personal.changed,
  });

  const mergedDailyRewards = {
    lastLoginDate: pickLaterDateKey(
      local.dailyRewards.lastLoginDate,
      cloud.dailyRewards.lastLoginDate,
    ),
    claimedDailyLoginDate: pickLaterDateKey(
      local.dailyRewards.claimedDailyLoginDate,
      cloud.dailyRewards.claimedDailyLoginDate,
    ),
    claimedDailyCompletionRewardDate: pickLaterDateKey(
      local.dailyRewards.claimedDailyCompletionRewardDate,
      cloud.dailyRewards.claimedDailyCompletionRewardDate,
    ),
  };

  const localDailyAhead =
    mergedDailyRewards.claimedDailyLoginDate !== cloud.dailyRewards.claimedDailyLoginDate ||
    mergedDailyRewards.claimedDailyCompletionRewardDate !==
      cloud.dailyRewards.claimedDailyCompletionRewardDate ||
    mergedDailyRewards.lastLoginDate !== cloud.dailyRewards.lastLoginDate;

  const mergedLastComebackDate = pickLaterDateKey(
    local.rewardSystems.lastComebackDate,
    cloud.rewardSystems.lastComebackDate,
  );
  const mergedProgressSettledThroughDate = pickLaterDateKey(
    local.rewardSystems.progressSettledThroughDate,
    cloud.rewardSystems.progressSettledThroughDate,
  );
  const mergedFreeze = mergeRewardFreezeState(local.rewardSystems, cloud.rewardSystems);
  const localRewardSystemsAhead =
    mergedLastComebackDate !== cloud.rewardSystems.lastComebackDate ||
    mergedProgressSettledThroughDate !== cloud.rewardSystems.progressSettledThroughDate ||
    mergedFreeze.lastFreezeUsedDate !== cloud.rewardSystems.lastFreezeUsedDate ||
    mergedFreeze.streakShieldDates.length !== cloud.rewardSystems.streakShieldDates.length ||
    mergedFreeze.streakFreezes !== cloud.rewardSystems.streakFreezes;
  // Local midnight settlement wrote coins/EXP that cloud has not received yet.
  const localSettlementOwnsProgress =
    Boolean(local.rewardSystems.progressSettledThroughDate) &&
    mergedProgressSettledThroughDate === local.rewardSystems.progressSettledThroughDate &&
    local.rewardSystems.progressSettledThroughDate !==
      cloud.rewardSystems.progressSettledThroughDate;

  const localHasExtraCompletions = local.completions.some(
    (completion) =>
      !cloud.completions.some(
        (entry) => entry.habitId === completion.habitId && entry.date === completion.date,
      ),
  );
  const localToday = local.completions.filter((completion) => completion.date === today);
  const cloudToday = cloud.completions.filter((completion) => completion.date === today);
  const localRemovedTodayClear = cloudToday.some(
    (completion) =>
      !localToday.some(
        (entry) => entry.habitId === completion.habitId && entry.date === completion.date,
      ),
  );

  const localLooksStale =
    local.userProgress.totalExp + 25 < cloud.userProgress.totalExp ||
    local.wallet.lifetimeCoinsEarned + 50 < cloud.wallet.lifetimeCoinsEarned;

  // Pending-only local drafts can look "stale" by settled EXP — still keep them
  // when they clearly have clears, undos, a newer daily-login claim, or a newer
  // day-settlement / comeback claim the cloud has not flushed yet.
  if (
    localLooksStale &&
    !localHasExtraCompletions &&
    !localRemovedTodayClear &&
    !localDailyAhead &&
    !localRewardSystemsAhead
  ) {
    return deliver(cloud, false);
  }

  const completionByKey = new Map<string, HabitQuestData["completions"][number]>();

  // Non-today: union cloud + local.
  for (const completion of cloud.completions) {
    if (completion.date === today) {
      continue;
    }
    completionByKey.set(`${completion.habitId}:${completion.date}`, completion);
  }
  for (const completion of local.completions) {
    if (completion.date === today) {
      continue;
    }
    const key = `${completion.habitId}:${completion.date}`;
    if (!completionByKey.has(key)) {
      completionByKey.set(key, completion);
    }
  }

  // Today: prefer local set (supports pending undos + unsynced clears).
  const preferLocalToday =
    !localLooksStale || localHasExtraCompletions || localRemovedTodayClear;
  const todaySource = preferLocalToday ? localToday : cloudToday;
  for (const completion of todaySource) {
    completionByKey.set(`${completion.habitId}:${completion.date}`, completion);
  }

  const addedCompletions = localHasExtraCompletions || localRemovedTodayClear;

  // Cloud owns habit membership. Re-adding local-only IDs resurrected habits after
  // surgical deletes whenever a stale browser draft was merged on boot/sync.
  const habitById = new Map(cloud.habits.map((habit) => [habit.id, habit]));
  let habitsChanged = false;
  for (const localHabit of local.habits) {
    const cloudHabit = habitById.get(localHabit.id);
    if (!cloudHabit) {
      continue;
    }
    if (localHabit.updatedAt > cloudHabit.updatedAt) {
      habitById.set(localHabit.id, localHabit);
      habitsChanged = true;
    }
  }

  const ownedIds = new Set<string>();
  for (const item of cloud.shopItems) {
    if (item.owned) {
      ownedIds.add(item.id);
    }
  }
  for (const item of local.shopItems) {
    if (item.owned) {
      ownedIds.add(item.id);
    }
  }

  const cloudOwnedCount = cloud.shopItems.filter((item) => item.owned).length;
  const localSpentMore =
    local.wallet.lifetimeCoinsSpent > cloud.wallet.lifetimeCoinsSpent;
  const addedOwned = ownedIds.size > cloudOwnedCount;

  if (
    !addedCompletions &&
    !habitsChanged &&
    !addedOwned &&
    !localSpentMore &&
    !localDailyAhead &&
    !localRewardSystemsAhead
  ) {
    return deliver(cloud, false);
  }

  const lifetimeCoinsEarned = Math.max(
    local.wallet.lifetimeCoinsEarned,
    cloud.wallet.lifetimeCoinsEarned,
  );
  const lifetimeCoinsSpent = Math.max(
    local.wallet.lifetimeCoinsSpent,
    cloud.wallet.lifetimeCoinsSpent,
  );

  function pickEquip(preferred: string | null, fallback: string | null) {
    if (preferred && ownedIds.has(preferred)) {
      return preferred;
    }
    if (fallback && ownedIds.has(fallback)) {
      return fallback;
    }
    return null;
  }

  const completions = [...completionByKey.values()].sort((a, b) =>
    a.date === b.date
      ? b.completedAt.localeCompare(a.completedAt)
      : b.date.localeCompare(a.date),
  );

  const todayCombo = completions.filter((completion) => completion.date === today).length;

  return deliver({
      ...cloud,
      habits: [...habitById.values()],
      completions,
      dailyRewards: mergedDailyRewards,
      // Prefer the draft that already locked the day in — otherwise refresh
      // re-settles and the comeback bonus celebration / payout fires again.
      userProgress: localSettlementOwnsProgress ? local.userProgress : cloud.userProgress,
      seasonPass: localSettlementOwnsProgress ? local.seasonPass : cloud.seasonPass,
      questArcs: localSettlementOwnsProgress ? local.questArcs : cloud.questArcs,
      shopItems: cloud.shopItems.map((item) => ({
        ...item,
        owned: ownedIds.has(item.id),
      })),
      wallet: {
        lifetimeCoinsEarned,
        lifetimeCoinsSpent,
        totalCoins: lifetimeCoinsEarned - lifetimeCoinsSpent,
      },
      equippedItems: {
        titleItemId: pickEquip(
          local.equippedItems.titleItemId,
          cloud.equippedItems.titleItemId,
        ),
        frameItemId: pickEquip(
          local.equippedItems.frameItemId,
          cloud.equippedItems.frameItemId,
        ),
        avatarItemId: pickEquip(
          local.equippedItems.avatarItemId,
          cloud.equippedItems.avatarItemId,
        ),
        themeItemId: pickEquip(
          local.equippedItems.themeItemId,
          cloud.equippedItems.themeItemId,
        ),
      },
      rewardSystems: {
        ...cloud.rewardSystems,
        lastComebackDate: mergedLastComebackDate,
        progressSettledThroughDate: mergedProgressSettledThroughDate,
        streakFreezes: mergedFreeze.streakFreezes,
        streakShieldDates: mergedFreeze.streakShieldDates,
        lastFreezeUsedDate: mergedFreeze.lastFreezeUsedDate,
        seasonPassCompletions: Math.max(
          local.rewardSystems.seasonPassCompletions,
          cloud.rewardSystems.seasonPassCompletions,
        ),
        todayCombo,
        comboDate: todayCombo > 0 ? today : null,
      },
  }, true);
}

function mergeMeasuredActivity(cloud: HabitQuestData, local: HabitQuestData) {
  const byKey = new Map<string, NonNullable<HabitQuestData["dayProgress"]>[number]>();
  for (const entry of cloud.dayProgress ?? []) {
    byKey.set(`${entry.habitId}:${entry.date}`, entry);
  }
  let changed = false;
  for (const entry of local.dayProgress ?? []) {
    const key = `${entry.habitId}:${entry.date}`;
    const existing = byKey.get(key);
    const newer =
      !existing ||
      entry.revision > existing.revision ||
      (entry.revision === existing.revision && entry.updatedAt > existing.updatedAt);
    if (!newer) {
      continue;
    }
    if (
      !existing ||
      existing.amount !== entry.amount ||
      existing.revision !== entry.revision
    ) {
      changed = true;
    }
    byKey.set(key, entry);
  }

  const cloudTimer = cloud.activeTimer ?? null;
  const localTimer = local.activeTimer ?? null;
  let timer = cloudTimer;
  if (!cloudTimer && localTimer) {
    timer = localTimer;
    changed = true;
  } else if (cloudTimer && localTimer && localTimer.revision > cloudTimer.revision) {
    timer = localTimer;
    changed = true;
  }

  return { rows: [...byKey.values()], timer, changed };
}

export function peekHabitQuestLocalSave(): HabitQuestData | null {
  if (!isBrowser()) {
    return null;
  }

  try {
    const rawValue = window.localStorage.getItem(STORAGE_KEY);
    if (!rawValue) {
      return null;
    }

    const parsed = JSON.parse(rawValue) as Partial<HabitQuestData> | null;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    if (!Array.isArray(parsed.habits) || !Array.isArray(parsed.completions)) {
      return null;
    }

    return normalizeHabitQuestData(parsed);
  } catch {
    return null;
  }
}

/**
 * True when this browser has guest progress worth migrating into an account.
 */
export function hasExtractableLocalProgress(data: HabitQuestData | null): boolean {
  if (!data) {
    return false;
  }

  return (
    data.completions.length > 0 ||
    (data.dayProgress?.length ?? 0) > 0 ||
    Boolean(data.activeTimer) ||
    data.userProgress.totalExp > 0 ||
    data.userProgress.totalCompletedHabits > 0 ||
    data.wallet.lifetimeCoinsEarned > 0 ||
    data.wallet.lifetimeCoinsSpent > 0 ||
    Boolean(data.settings.displayName.trim()) ||
    data.shopItems.some((item) => item.owned && !isStarterCosmetic(item.id)) ||
    data.achievements.some((achievement) => achievement.unlocked) ||
    data.settings.onboardingCompleted
  );
}

export function isGuestPlayEnabled() {
  if (!isBrowser()) {
    return false;
  }

  try {
    return window.localStorage.getItem(GUEST_PLAY_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGuestPlayEnabled(enabled: boolean) {
  if (!isBrowser()) {
    return;
  }

  try {
    if (enabled) {
      window.localStorage.setItem(GUEST_PLAY_KEY, "1");
    } else {
      window.localStorage.removeItem(GUEST_PLAY_KEY);
    }
  } catch {
    // Ignore quota / private mode failures.
  }
}

export function loadHabitQuestData(): HabitQuestData {
  const peeked = peekHabitQuestLocalSave();
  return peeked ?? createSeedData();
}

export function saveHabitQuestData(data: HabitQuestData) {
  if (!isBrowser()) {
    return;
  }

  // Always write a local cache — signed-in play still needs this so a refresh
  // before the cloud flush finishes does not wipe purchases / spends.
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...data,
        version: SAVE_VERSION,
      }),
    );
  } catch {
    // Ignore storage errors to keep the app functional.
  }
}

/** Drop the on-device save without clearing the signed-in profile cache. */
export function discardLocalGameSave() {
  if (!isBrowser()) {
    return;
  }

  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(GUEST_PLAY_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function clearHabitQuestData() {
  if (!isBrowser()) {
    return;
  }

  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(GUEST_PLAY_KEY);
  } catch {
    // Ignore storage errors.
  }

  clearCachedAuthUser();
}

function isAuthUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== "object") {
    return false;
  }
  const candidate = value as Partial<AuthUser>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.email === "string" &&
    typeof candidate.displayName === "string" &&
    (candidate.uid === undefined || typeof candidate.uid === "string") &&
    (candidate.role === "admin" || candidate.role === "user")
  );
}

/** Last signed-in profile for optimistic first paint on refresh. */
export function peekCachedAuthUser(): AuthUser | null {
  if (!isBrowser()) {
    return null;
  }

  try {
    const rawValue = window.localStorage.getItem(AUTH_CACHE_KEY);
    if (!rawValue) {
      return null;
    }
    const parsed: unknown = JSON.parse(rawValue);
    if (!isAuthUser(parsed)) {
      return null;
    }
    return { ...parsed, uid: parsed.uid ?? "" };
  } catch {
    return null;
  }
}

export function cacheAuthUser(user: AuthUser) {
  if (!isBrowser()) {
    return;
  }

  try {
    window.localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage errors.
  }
}

let clientSession = 0;

/** Drops in-flight boot results so a logout cannot be overwritten by an older sign-in. */
export function invalidateClientSession() {
  clientSession += 1;
}

export function clientSessionId() {
  return clientSession;
}

export function clearCachedAuthUser() {
  if (!isBrowser()) {
    return;
  }

  try {
    window.localStorage.removeItem(AUTH_CACHE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function exportHabitQuestData(data: HabitQuestData) {
  return JSON.stringify(
    {
      ...data,
      version: SAVE_VERSION,
      exportedAt: new Date().toISOString(),
    },
    null,
    2,
  );
}

export function parseImportedHabitQuestData(rawValue: string): HabitQuestData | null {
  try {
    const parsed = JSON.parse(rawValue) as Partial<HabitQuestData> | null;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    if (!Array.isArray(parsed.habits) || !Array.isArray(parsed.completions)) {
      return null;
    }

    return normalizeHabitQuestData(parsed);
  } catch {
    return null;
  }
}
