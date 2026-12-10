import { isStarterCosmetic } from "./catalog";
import {
  DAILY_COMPLETION_COINS,
  DAILY_LOGIN_COINS,
  DIFFICULTY_EXP,
  MINIMUM_COMPLETION_EXP_RATIO,
  MIN_HABITS_FOR_DAILY_REWARD,
  RECURRENCE_LABELS,
  STREAK_BONUSES,
  UNLOCK_LABELS,
  WEEKDAY_LABELS,
} from "./constants";
import {
  defaultHabitLoopFields,
  normalizeHabitLoopFormFields,
  sortHabitsByLoop,
} from "./habit-loop";
import { isArchivedOnDate, isPausedOnDate, matchesRecurrence, scheduleForDate } from "./habit-lifecycle";
import type {
  Achievement,
  Challenge,
  ChallengePeriod,
  DailyRewardState,
  ExpHistoryEntry,
  Habit,
  HabitCompletion,
  HabitDifficulty,
  HabitFormValues,
  HabitQuestData,
  LevelUnlock,
  ShopItem,
  UnlockFeature,
  UserProgress,
} from "./types";

export function createId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getTodayDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getLocalDateString(date = new Date()) {
  return getTodayDateKey(date);
}

export function fromDateString(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getDaysBetween(from: string, to: string) {
  const fromTime = startOfDay(fromDateString(from)).getTime();
  const toTime = startOfDay(fromDateString(to)).getTime();
  return Math.round((toTime - fromTime) / 86400000);
}

export function getStartOfCurrentWeekKey(referenceDate = new Date()) {
  const date = new Date(referenceDate);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return getTodayDateKey(date);
}

export function getEndOfCurrentWeekKey(referenceDate = new Date()) {
  const date = fromDateString(getStartOfCurrentWeekKey(referenceDate));
  date.setDate(date.getDate() + 6);
  return getTodayDateKey(date);
}

/** How many habit clears the current schedule can produce between Monday and Sunday. */
export function getWeeklyCompletionCapacity(
  habits: Habit[],
  referenceDate = new Date(),
) {
  const start = getStartOfCurrentWeekKey(referenceDate);
  const end = getEndOfCurrentWeekKey(referenceDate);
  let count = 0;
  for (let offset = 0; offset <= getDaysBetween(start, end); offset += 1) {
    const date = fromDateString(start);
    date.setDate(date.getDate() + offset);
    const key = getTodayDateKey(date);
    count += habits.filter((habit) => isHabitDueOnDate(habit, key)).length;
  }
  return count;
}

export function getStartOfCurrentMonthKey(referenceDate = new Date()) {
  return getTodayDateKey(new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1));
}

export function getEndOfCurrentMonthKey(referenceDate = new Date()) {
  return getTodayDateKey(new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0));
}

export function isDateInRange(date: string, start: string, end: string) {
  return getDaysBetween(start, date) >= 0 && getDaysBetween(date, end) >= 0;
}

export function formatDateLabel(date: string) {
  return fromDateString(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

export function getDifficultyExp(difficulty: HabitDifficulty) {
  return DIFFICULTY_EXP[difficulty];
}

export function getMinimumCompletionExp(difficulty: HabitDifficulty) {
  return Math.max(1, Math.round(DIFFICULTY_EXP[difficulty] * MINIMUM_COMPLETION_EXP_RATIO));
}

export function getLevelState(totalExp: number) {
  let level = 1;
  let expIntoLevel = totalExp;
  let requiredExp = level * 100;

  while (expIntoLevel >= requiredExp) {
    expIntoLevel -= requiredExp;
    level += 1;
    requiredExp = level * 100;
  }

  return {
    level,
    expIntoLevel,
    requiredExp,
    progressPercent: requiredExp === 0 ? 0 : (expIntoLevel / requiredExp) * 100,
  };
}

export function createExpEntry(
  amount: number,
  date: string,
  source: ExpHistoryEntry["source"],
  label: string,
) {
  return {
    id: createId("exp"),
    amount,
    date,
    source,
    label,
  } satisfies ExpHistoryEntry;
}

export function hasCompletionForDate(
  completions: HabitCompletion[],
  habitId: string,
  date: string,
) {
  return completions.some((completion) => completion.habitId === habitId && completion.date === date);
}

export function getWeeklyWeekday(habit: Habit) {
  if (habit.customDays.length > 0) {
    return habit.customDays[0]!;
  }

  return fromDateString(habit.createdAt.slice(0, 10)).getDay();
}

export function isHabitDueOnDate(habit: Habit, date: string) {
  const habitCreatedDate = habit.createdAt.slice(0, 10);
  if (date < habitCreatedDate) {
    return false;
  }
  if (isArchivedOnDate(habit, date) || isPausedOnDate(habit, date)) {
    return false;
  }

  const schedule = scheduleForDate(habit, date);
  if (schedule.certainty === "unknown") {
    return false;
  }

  return matchesRecurrence(habit, date, schedule.recurrence, schedule.customDays);
}

export function selectCurrentChallenge(
  challenges: Challenge[],
  period: ChallengePeriod,
  referenceDate = new Date(),
) {
  const startsAt =
    period === "weekly"
      ? getStartOfCurrentWeekKey(referenceDate)
      : getStartOfCurrentMonthKey(referenceDate);
  return (
    challenges.find((challenge) => challenge.period === period && challenge.startsAt === startsAt) ??
    null
  );
}

export function getDueHabitsForDate(habits: Habit[], date: string) {
  return sortHabitsByLoop(habits.filter((habit) => isHabitDueOnDate(habit, date)));
}

export function describeRecurrence(habit: Habit) {
  if (habit.recurrence === "daily") {
    return RECURRENCE_LABELS.daily;
  }

  if (habit.recurrence === "weekly") {
    return `Weekly • ${WEEKDAY_LABELS[getWeeklyWeekday(habit)]}`;
  }

  if (!habit.customDays.length) {
    return "Custom";
  }

  return habit.customDays.map((day) => WEEKDAY_LABELS[day]).join(" • ");
}

export function getUniqueCompletionDates(completions: HabitCompletion[]) {
  return Array.from(new Set(completions.map((completion) => completion.date))).sort();
}

export function getStreakStats(
  completions: HabitCompletion[],
  referenceDate = getTodayDateKey(),
  shieldDates: string[] = [],
) {
  const uniqueDates = Array.from(
    new Set([
      ...getUniqueCompletionDates(completions),
      ...shieldDates.filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry)),
    ]),
  ).sort();
  if (!uniqueDates.length) {
    return {
      currentStreak: 0,
      bestStreak: 0,
      lastCompletedDate: null,
    };
  }

  let bestStreak = 1;
  let runningBest = 1;

  for (let index = 1; index < uniqueDates.length; index += 1) {
    const gap = getDaysBetween(uniqueDates[index - 1]!, uniqueDates[index]!);
    runningBest = gap === 1 ? runningBest + 1 : 1;
    bestStreak = Math.max(bestStreak, runningBest);
  }

  const lastCompletedDate = uniqueDates[uniqueDates.length - 1]!;
  const daysSinceLastCompletion = getDaysBetween(lastCompletedDate, referenceDate);

  if (daysSinceLastCompletion > 1) {
    return {
      currentStreak: 0,
      bestStreak,
      lastCompletedDate,
    };
  }

  let currentStreak = 1;
  for (let index = uniqueDates.length - 1; index > 0; index -= 1) {
    const gap = getDaysBetween(uniqueDates[index - 1]!, uniqueDates[index]!);
    if (gap !== 1) {
      break;
    }
    currentStreak += 1;
  }

  return {
    currentStreak,
    bestStreak,
    lastCompletedDate,
  };
}

export function getStreakBonus(currentStreak: number) {
  return STREAK_BONUSES[currentStreak] ?? 0;
}

export function syncProgress(
  progress: UserProgress,
  completions: HabitCompletion[],
  extra: Partial<UserProgress>,
  shieldDates: string[] = [],
  referenceDate = getTodayDateKey(),
) {
  const streakStats = getStreakStats(completions, referenceDate, shieldDates);
  const levelState = getLevelState(extra.totalExp ?? progress.totalExp);

  return {
    ...progress,
    ...extra,
    level: levelState.level,
    currentStreak: streakStats.currentStreak,
    bestStreak: Math.max(progress.bestStreak, streakStats.bestStreak),
    lastCompletedDate: streakStats.lastCompletedDate,
  };
}

export function normalizeFormValues(values: HabitFormValues): HabitFormValues {
  const title = values.title.trim();
  const description = values.description.trim();
  const customDays = [...values.customDays].sort((left, right) => left - right);
  const loopFields = normalizeHabitLoopFormFields({
    stackAfter: values.stackAfter ?? "",
    stackAfterHabitId: values.stackAfterHabitId ?? null,
    cueTime: values.cueTime ?? null,
    cueContext: values.cueContext ?? "",
    identityWhy: values.identityWhy ?? "",
    desiredFeeling: values.desiredFeeling ?? "",
    tinyVersion: values.tinyVersion ?? "",
  });

  if (values.recurrence === "weekly") {
    return {
      ...values,
      ...loopFields,
      title,
      description,
      customDays: customDays.length ? [customDays[0]!] : [new Date().getDay()],
    };
  }

  if (values.recurrence === "custom") {
    return {
      ...values,
      ...loopFields,
      title,
      description,
      customDays: customDays.length ? customDays : [1, 3, 5],
    };
  }

  return {
    ...values,
    ...loopFields,
    title,
    description,
    customDays: [],
  };
}

export function emptyHabitFormValues(): HabitFormValues {
  return {
    title: "",
    description: "",
    difficulty: "easy",
    recurrence: "daily",
    customDays: [],
    ...defaultHabitLoopFields(),
  };
}

export function getPeriodStreakDays(
  completions: HabitCompletion[],
  start: string,
  end: string,
) {
  const uniqueDates = Array.from(
    new Set(
      getCompletionsInRange(completions, start, end).map((completion) => completion.date),
    ),
  ).sort();

  if (!uniqueDates.length) {
    return 0;
  }

  let bestStreak = 1;
  let running = 1;

  for (let index = 1; index < uniqueDates.length; index += 1) {
    const gap = getDaysBetween(uniqueDates[index - 1]!, uniqueDates[index]!);
    running = gap === 1 ? running + 1 : 1;
    bestStreak = Math.max(bestStreak, running);
  }

  return bestStreak;
}

export function removeCompletionsFromProgress(
  data: HabitQuestData,
  removedCompletions: HabitCompletion[],
  habitTitleById: Map<string, string>,
): HabitQuestData {
  if (!removedCompletions.length) {
    return data;
  }

  const removedIds = new Set(removedCompletions.map((completion) => completion.id));
  const remainingCompletions = data.completions.filter((completion) => !removedIds.has(completion.id));
  const removedExp = removedCompletions.reduce(
    (sum, completion) => sum + completion.expEarned + completion.streakBonusExp,
    0,
  );

  const habitRemovals = removedCompletions.map((completion) => ({
    date: completion.date,
    label: `${habitTitleById.get(completion.habitId) ?? "Habit"} completed`,
    amount: completion.expEarned,
  }));
  const streakRemovals = removedCompletions
    .filter((completion) => completion.streakBonusExp > 0)
    .map((completion) => ({
      date: completion.date,
      amount: completion.streakBonusExp,
    }));

  const expHistory = data.userProgress.expHistory.filter((entry) => {
    if (entry.source === "habit") {
      const matchIndex = habitRemovals.findIndex(
        (removal) =>
          removal.date === entry.date &&
          removal.label === entry.label &&
          removal.amount === entry.amount,
      );

      if (matchIndex >= 0) {
        habitRemovals.splice(matchIndex, 1);
        return false;
      }
    }

    if (entry.source === "streak") {
      const matchIndex = streakRemovals.findIndex(
        (removal) => removal.date === entry.date && removal.amount === entry.amount,
      );

      if (matchIndex >= 0) {
        streakRemovals.splice(matchIndex, 1);
        return false;
      }
    }

    return true;
  });

  const totalExp = Math.max(0, data.userProgress.totalExp - removedExp);
  const shieldDates = data.rewardSystems?.streakShieldDates?.filter((entry) =>
    /^\d{4}-\d{2}-\d{2}$/.test(entry),
  ) ?? [];

  return {
    ...data,
    completions: remainingCompletions,
    userProgress: syncProgress(data.userProgress, remainingCompletions, {
      totalCompletedHabits: remainingCompletions.length,
      totalExp,
      expHistory,
    }, shieldDates),
  };
}

export function clawbackDailyCompletionReward(data: HabitQuestData, dateKey = getTodayDateKey()) {
  if (data.dailyRewards.claimedDailyCompletionRewardDate !== dateKey) {
    return { data, clawedBackCoins: 0 };
  }

  const dailyCompletion = checkDailyCompletion(data, dateKey);
  if (dailyCompletion.qualifiesForReward) {
    return { data, clawedBackCoins: 0 };
  }

  return {
    data: {
      ...data,
      wallet: {
        ...data.wallet,
        totalCoins: data.wallet.totalCoins - DAILY_COMPLETION_COINS,
        lifetimeCoinsEarned: Math.max(0, data.wallet.lifetimeCoinsEarned - DAILY_COMPLETION_COINS),
      },
      dailyRewards: {
        ...data.dailyRewards,
        claimedDailyCompletionRewardDate: null,
      },
    },
    clawedBackCoins: DAILY_COMPLETION_COINS,
  };
}

export function getCompletionsInRange(
  completions: HabitCompletion[],
  start: string,
  end: string,
) {
  return completions.filter((completion) => isDateInRange(completion.date, start, end));
}

export function getExpInRange(
  expHistory: ExpHistoryEntry[],
  start: string,
  end: string,
) {
  return expHistory.filter((entry) => isDateInRange(entry.date, start, end));
}

export function hasClaimedDailyReward(
  dailyRewards: DailyRewardState,
  type: "login" | "completion",
  dateKey = getTodayDateKey(),
) {
  return type === "login"
    ? dailyRewards.claimedDailyLoginDate === dateKey
    : dailyRewards.claimedDailyCompletionRewardDate === dateKey;
}

export function checkDailyCompletion(data: HabitQuestData, dateKey = getTodayDateKey()) {
  const dueHabits = getDueHabitsForDate(data.habits, dateKey);
  const completedHabitIds = new Set(
    data.completions.filter((completion) => completion.date === dateKey).map((completion) => completion.habitId),
  );
  const completedDueHabits = dueHabits.filter((habit) => completedHabitIds.has(habit.id));

  const allRequiredHabitsCompleted =
    dueHabits.length > 0 && completedDueHabits.length === dueHabits.length;
  const minimumHabitThresholdMet =
    completedDueHabits.length >= MIN_HABITS_FOR_DAILY_REWARD;

  return {
    dateKey,
    dueHabits,
    completedDueHabits,
    completedCount: completedDueHabits.length,
    allRequiredHabitsCompleted,
    minimumHabitThresholdMet,
    qualifiesForReward: allRequiredHabitsCompleted && minimumHabitThresholdMet,
    completionRewardCoins: DAILY_COMPLETION_COINS,
  };
}

function getChallengeProgressValue(
  challenge: Challenge,
  data: HabitQuestData,
) {
  if (challenge.type === "habit-completions") {
    return getCompletionsInRange(data.completions, challenge.startsAt, challenge.endsAt).length;
  }

  if (challenge.type === "streak-days") {
    return Math.min(
      getPeriodStreakDays(data.completions, challenge.startsAt, challenge.endsAt),
      challenge.target,
    );
  }

  if (challenge.type === "exp-earned") {
    return getExpInRange(
      data.userProgress.expHistory,
      challenge.startsAt,
      challenge.endsAt,
    ).reduce((sum, entry) => sum + entry.amount, 0);
  }

  return 0;
}

export function calculateChallengeProgress(
  challenge: Challenge,
  data: HabitQuestData,
  referenceDate = new Date(),
) {
  const expectedStartsAt =
    challenge.period === "weekly"
      ? getStartOfCurrentWeekKey(referenceDate)
      : getStartOfCurrentMonthKey(referenceDate);
  const expectedEndsAt =
    challenge.period === "weekly"
      ? getEndOfCurrentWeekKey(referenceDate)
      : getEndOfCurrentMonthKey(referenceDate);

  const shouldReset =
    challenge.startsAt !== expectedStartsAt || challenge.endsAt !== expectedEndsAt;

  const normalizedChallenge = shouldReset
    ? {
        ...challenge,
        progress: 0,
        completed: false,
        claimed: false,
        startsAt: expectedStartsAt,
        endsAt: expectedEndsAt,
      }
    : challenge;

  const progress = getChallengeProgressValue(normalizedChallenge, data);

  return {
    ...normalizedChallenge,
    progress,
    completed: progress >= normalizedChallenge.target,
  };
}

function periodBounds(period: Challenge["period"], referenceDate: Date) {
  if (period === "weekly") {
    return {
      startsAt: getStartOfCurrentWeekKey(referenceDate),
      endsAt: getEndOfCurrentWeekKey(referenceDate),
    };
  }
  return {
    startsAt: getStartOfCurrentMonthKey(referenceDate),
    endsAt: getEndOfCurrentMonthKey(referenceDate),
  };
}

export function reconcileChallenges(
  challenges: Challenge[],
  data: HabitQuestData,
  referenceDate = new Date(),
) {
  const autoClaims: Challenge[] = [];
  const next: Challenge[] = [];
  const covered = new Set<string>();
  const paidKeys = new Set<string>();

  for (const challenge of challenges) {
    const bounds = periodBounds(challenge.period, referenceDate);
    const current =
      challenge.startsAt === bounds.startsAt && challenge.endsAt === bounds.endsAt;
    if (current) {
      next.push(calculateChallengeProgress(challenge, data, referenceDate));
      covered.add(challenge.key);
      continue;
    }

    if (challenge.completed && !challenge.claimed && !paidKeys.has(challenge.key)) {
      const settled = { ...challenge, claimed: true };
      paidKeys.add(challenge.key);
      autoClaims.push(settled);
      next.push(settled);
      continue;
    }

    next.push(challenge.completed && !challenge.claimed ? { ...challenge, claimed: true } : challenge);
  }

  for (const key of new Set(challenges.map((challenge) => challenge.key))) {
    if (covered.has(key)) {
      continue;
    }
    const template = challenges.find((challenge) => challenge.key === key);
    if (!template) {
      continue;
    }
    const bounds = periodBounds(template.period, referenceDate);
    next.push(
      calculateChallengeProgress(
        {
          ...template,
          id: createId("challenge"),
          progress: 0,
          completed: false,
          claimed: false,
          startsAt: bounds.startsAt,
          endsAt: bounds.endsAt,
        },
        data,
        referenceDate,
      ),
    );
  }

  return {
    challenges: next,
    autoClaims,
  };
}

function hasBoughtCosmetic(shopItems: ShopItem[]) {
  return shopItems.some(
    (item) => item.owned && item.price > 0 && !item.exclusive && !isStarterCosmetic(item.id),
  );
}

export function unlockAchievements(data: HabitQuestData) {
  const now = new Date().toISOString();
  const boughtCosmetic = hasBoughtCosmetic(data.shopItems);
  const weeklyChallengeCompleted = data.challenges.some(
    (challenge) => challenge.period === "weekly" && challenge.completed,
  );

  return data.achievements.map((achievement) => {
    const shouldUnlock =
      (achievement.key === "first-habit-completed" && data.userProgress.totalCompletedHabits >= 1) ||
      (achievement.key === "reach-level-2" && data.userProgress.level >= 2) ||
      (achievement.key === "seven-day-streak" && data.userProgress.currentStreak >= 7) ||
      (achievement.key === "thirty-day-streak" && data.userProgress.currentStreak >= 30) ||
      (achievement.key === "complete-50-habits" && data.userProgress.totalCompletedHabits >= 50) ||
      (achievement.key === "complete-100-habits" && data.userProgress.totalCompletedHabits >= 100) ||
      (achievement.key === "reach-level-5" && data.userProgress.level >= 5) ||
      (achievement.key === "reach-level-10" && data.userProgress.level >= 10) ||
      (achievement.key === "buy-first-cosmetic" && boughtCosmetic) ||
      (achievement.key === "complete-weekly-challenge" && weeklyChallengeCompleted) ||
      (achievement.key === "complete-season-pass" &&
        data.rewardSystems.seasonPassCompletions >= 1);

    if (achievement.key === "buy-first-cosmetic" && achievement.unlocked && !shouldUnlock) {
      return {
        ...achievement,
        unlocked: false,
        unlockedAt: null,
      };
    }

    if (achievement.unlocked || !shouldUnlock) {
      return achievement;
    }

    return {
      ...achievement,
      unlocked: true,
      unlockedAt: now,
    };
  });
}

export function getPendingAchievementRewards(achievements: Achievement[]) {
  return achievements.filter((achievement) => achievement.unlocked && !achievement.rewardedAt);
}

export function checkLevelUnlocks(
  levelUnlocks: LevelUnlock[],
  level: number,
) {
  const now = new Date().toISOString();
  const newlyUnlocked: LevelUnlock[] = [];

  const updated = levelUnlocks.map((unlock) => {
    if (unlock.unlocked || level < unlock.requiredLevel) {
      return unlock;
    }

    const nextUnlock = {
      ...unlock,
      unlocked: true,
      unlockedAt: now,
    };

    // Starting-level features are available immediately. Unlock them quietly
    // so a new or existing level-1 save does not celebrate them.
    if (unlock.requiredLevel > 1) {
      newlyUnlocked.push(nextUnlock);
    }
    return nextUnlock;
  });

  return {
    levelUnlocks: updated,
    newlyUnlocked,
  };
}

export function isFeatureUnlocked(
  levelUnlocks: LevelUnlock[],
  feature: UnlockFeature,
) {
  return levelUnlocks.some((unlock) => unlock.feature === feature && unlock.unlocked);
}

export function getNextLevelUnlock(levelUnlocks: LevelUnlock[], level: number) {
  return [...levelUnlocks]
    .filter((unlock) => !unlock.unlocked && unlock.requiredLevel > level)
    .sort((left, right) => left.requiredLevel - right.requiredLevel)[0] ?? null;
}

export function getUnlockLabel(feature: UnlockFeature) {
  return UNLOCK_LABELS[feature];
}

export function getEquippedItem(shopItems: ShopItem[], itemId: string | null) {
  return shopItems.find((item) => item.id === itemId) ?? null;
}

export function getWeeklyActivity(data: HabitQuestData, referenceDate = new Date()) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(referenceDate);
    day.setDate(referenceDate.getDate() - (6 - index));
    const date = getTodayDateKey(day);
    const dueHabits = getDueHabitsForDate(data.habits, date);
    const completed = data.completions.filter((completion) => completion.date === date);
    const exp = data.userProgress.expHistory
      .filter((entry) => entry.date === date)
      .reduce((sum, entry) => sum + entry.amount, 0);

    return {
      date,
      label: WEEKDAY_LABELS[day.getDay()],
      completed: completed.length,
      due: dueHabits.length,
      exp,
      completionRate: dueHabits.length ? Math.round((completed.length / dueHabits.length) * 100) : 0,
    };
  });
}

export function getCompletionRate(data: HabitQuestData) {
  const weekly = getWeeklyActivity(data);
  const totals = weekly.reduce(
    (accumulator, day) => {
      accumulator.completed += day.completed;
      accumulator.due += day.due;
      return accumulator;
    },
    { completed: 0, due: 0 },
  );

  return totals.due ? Math.round((totals.completed / totals.due) * 100) : 0;
}

export type ContributionLevel = 0 | 1 | 2 | 3 | 4;

export interface ContributionDay {
  date: string;
  count: number;
  level: ContributionLevel;
}

export interface ContributionWeek {
  days: ContributionDay[];
  monthLabel: string | null;
}

function shiftDateKey(dateKey: string, days: number) {
  const date = fromDateString(dateKey);
  date.setDate(date.getDate() + days);
  return getTodayDateKey(date);
}

function contributionLevelForCount(count: number, maxCount: number): ContributionLevel {
  if (count <= 0) {
    return 0;
  }
  if (maxCount <= 1) {
    return 1;
  }
  const ratio = count / maxCount;
  if (ratio <= 0.25) {
    return 1;
  }
  if (ratio <= 0.5) {
    return 2;
  }
  if (ratio <= 0.75) {
    return 3;
  }
  return 4;
}

/** Calendar years available for the contribution graph (newest first). */
export function getContributionYears(
  completions: HabitCompletion[],
  today = getTodayDateKey(),
) {
  const currentYear = fromDateString(today).getFullYear();
  let earliest = currentYear;
  for (const completion of completions) {
    const year = Number(completion.date.slice(0, 4));
    if (Number.isFinite(year) && year < earliest) {
      earliest = year;
    }
  }

  const years: number[] = [];
  for (let year = currentYear; year >= earliest; year -= 1) {
    years.push(year);
  }
  return years;
}

/** GitHub-style calendar-year grid: Sunday-first weeks for `year`. */
export function getContributionActivity(
  completions: HabitCompletion[],
  year: number,
  today = getTodayDateKey(),
) {
  const counts = new Map<string, number>();
  for (const completion of completions) {
    if (Number(completion.date.slice(0, 4)) !== year) {
      continue;
    }
    counts.set(completion.date, (counts.get(completion.date) ?? 0) + 1);
  }

  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const rangeEnd = today < yearEnd ? today : yearEnd;
  const visibleEnd = rangeEnd < yearStart ? yearStart : rangeEnd;

  const gridStart = shiftDateKey(yearStart, -fromDateString(yearStart).getDay());
  const gridEnd = shiftDateKey(visibleEnd, 6 - fromDateString(visibleEnd).getDay());
  const totalDays = getDaysBetween(gridStart, gridEnd) + 1;

  const rawDays: Array<{ date: string; count: number; inYear: boolean }> = [];
  let maxCount = 0;
  for (let offset = 0; offset < totalDays; offset += 1) {
    const date = shiftDateKey(gridStart, offset);
    const inYear = date >= yearStart && date <= yearEnd;
    const count = inYear && date <= today ? (counts.get(date) ?? 0) : 0;
    if (inYear && date <= today) {
      maxCount = Math.max(maxCount, count);
    }
    rawDays.push({ date, count, inYear });
  }

  const days: ContributionDay[] = rawDays.map((day) => ({
    date: day.date,
    count: day.count,
    level:
      !day.inYear || day.date > today
        ? 0
        : contributionLevelForCount(day.count, maxCount),
  }));

  const weekCount = Math.ceil(days.length / 7);
  const weeks: ContributionWeek[] = [];
  let previousMonth = -1;
  for (let weekIndex = 0; weekIndex < weekCount; weekIndex += 1) {
    const weekDays = days.slice(weekIndex * 7, weekIndex * 7 + 7);
    const anchor =
      weekDays.find((day) => day.date >= yearStart && day.date <= visibleEnd) ?? weekDays[0]!;
    const month = fromDateString(anchor.date).getMonth();
    const showMonth = month !== previousMonth && anchor.date >= yearStart && anchor.date <= yearEnd;
    if (showMonth) {
      previousMonth = month;
    }
    weeks.push({
      days: weekDays,
      monthLabel: showMonth
        ? fromDateString(anchor.date).toLocaleDateString("en-US", { month: "short" })
        : null,
    });
  }

  const visibleDays = days.filter(
    (day) => day.date >= yearStart && day.date <= visibleEnd && day.date <= today,
  );
  const totalCompletions = visibleDays.reduce((sum, day) => sum + day.count, 0);
  const totalActiveDays = visibleDays.filter((day) => day.count > 0).length;

  return {
    year,
    weeks,
    days: visibleDays,
    totalCompletions,
    totalActiveDays,
    maxCount,
  };
}

export function getProfileDisplay(
  shopItems: ShopItem[],
  equippedItems: HabitQuestData["equippedItems"],
) {
  const title = getEquippedItem(shopItems, equippedItems.titleItemId);
  const frame = getEquippedItem(shopItems, equippedItems.frameItemId);
  const avatar = getEquippedItem(shopItems, equippedItems.avatarItemId);

  return {
    title,
    frame,
    avatar,
  };
}

export function getDailyRewardSummary(dailyRewards: DailyRewardState, data: HabitQuestData, dateKey = getTodayDateKey()) {
  const dailyCompletion = checkDailyCompletion(data, dateKey);

  return {
    loginClaimed: hasClaimedDailyReward(dailyRewards, "login", dateKey),
    completionClaimed: hasClaimedDailyReward(dailyRewards, "completion", dateKey),
    dailyLoginCoins: DAILY_LOGIN_COINS,
    dailyCompletionCoins: DAILY_COMPLETION_COINS,
    ...dailyCompletion,
  };
}
