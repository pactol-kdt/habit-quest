export type HabitDifficulty = "easy" | "medium" | "hard";
export type HabitRecurrence = "daily" | "weekly" | "custom";
export type ChallengePeriod = "weekly" | "monthly";
export type ChallengeType = "habit-completions" | "streak-days" | "exp-earned";
export type ShopCategory = "title" | "frame" | "avatar" | "theme";
export type ShopRarity = "common" | "rare" | "epic" | "legendary";
export type UnlockFeature =
  | "titles"
  | "weekly-challenges"
  | "profile-frames"
  | "monthly-challenges"
  | "legendary-cosmetics"
  | "themes"
  | "quest-arcs"
  | "season-pass";

export type QuestObjectiveType = "habit-completions" | "hard-completions" | "streak-days";
/** Private feeling after a finish, or a dismissal of that prompt. Never shared with friends. */
export type CompletionReflection = "better" | "fine" | "hard";
/** Stored on the completion. `dismissed` means the prompt was handled and should not return. */
export type CompletionReflectionRecord = CompletionReflection | "dismissed";
export type CelebrationKind =
  | "streak-milestone"
  | "quest-chapter"
  | "comeback"
  | "crit"
  | "season-level"
  | "achievement"
  | "unlock"
  | "shop";

export interface Habit {
  id: string;
  title: string;
  description: string;
  difficulty: HabitDifficulty;
  recurrence: HabitRecurrence;
  customDays: number[];
  /** Free-text anchor: "After I pour coffee…" */
  stackAfter: string;
  /** Optional: stack after clearing another habit today. */
  stackAfterHabitId: string | null;
  /** Local trigger time `HH:mm`, or null for no timed trigger. */
  cueTime: string | null;
  /** Place / context trigger (desk, gym, kitchen…). */
  cueContext: string;
  /** Identity motivation: "I'm someone who…" / why it matters. */
  identityWhy: string;
  /** Feeling you want after the response — the motivation pull. */
  desiredFeeling: string;
  /** Bare minimum version when resistance is high. */
  tinyVersion: string;
  createdAt: string;
  updatedAt: string;
  /** Set while the habit is archived. Historical completions stay. */
  archivedAt?: string | null;
  /** Set while the habit is paused. */
  pausedAt?: string | null;
  /**
   * Calendar date the habit becomes due again.
   * Null with `pausedAt` means paused until a manual resume.
   */
  pauseUntil?: string | null;
  pauseIntervals?: HabitPauseInterval[];
  archiveIntervals?: HabitArchiveInterval[];
  /**
   * Recorded schedule changes. Dates before the first period are unknown:
   * they are not rewritten to match the current recurrence.
   */
  schedulePeriods?: HabitSchedulePeriod[];
  /** Empty or omitted means a simple checkbox habit. */
  trackingPeriods?: HabitTrackingPeriod[];
}

export interface HabitPauseInterval {
  id: string;
  /** Inclusive calendar date. */
  startedOn: string;
  /** Exclusive resume date. Null while an indefinite pause is open. */
  endedOn: string | null;
}

export interface HabitArchiveInterval {
  id: string;
  startedOn: string;
  /** Exclusive restore date. Null while archived. */
  endedOn: string | null;
}

export interface HabitSchedulePeriod {
  id: string;
  /** Inclusive first date this recurrence is known to apply. */
  effectiveFrom: string;
  recurrence: HabitRecurrence;
  customDays: number[];
  certainty: "recorded";
}

/** Missing periods mean a simple checkbox habit. */
export type TrackingKind = "simple" | "quantity" | "counter" | "duration";

/**
 * Effective-dated measurement. Quantity amounts are thousandths of a unit.
 * Counter amounts are whole counts. Duration amounts are seconds.
 */
export interface HabitTrackingPeriod {
  id: string;
  effectiveFrom: string;
  kind: TrackingKind;
  fullTarget: number;
  minimumTarget: number | null;
  unit: string;
  step: number;
}

export interface HabitDayProgress {
  id: string;
  habitId: string;
  date: string;
  amount: number;
  trackingPeriodId: string;
  revision: number;
  /** Recent idempotency keys. Bounded. */
  operationIds: string[];
  updatedAt: string;
}

/** One running or paused duration session for the whole save. */
export interface HabitTimerSession {
  id: string;
  habitId: string;
  /** Occurrence date the session was started on. Elapsed time stays on this date. */
  date: string;
  status: "running" | "paused";
  runningSince: string | null;
  accumulatedSeconds: number;
  revision: number;
  /** IANA zone captured when the session started. Midnight is calculated here. */
  timeZone?: string;
}

export interface HabitCompletion {
  id: string;
  habitId: string;
  date: string;
  expEarned: number;
  streakBonusExp: number;
  completedAt: string;
  crit?: boolean;
  /** Tiny-version finish. Still counts as done for the day, with less level progress. */
  minimum?: boolean;
  /** Private post-completion feeling, or `dismissed` when the prompt was skipped. */
  reflection?: CompletionReflectionRecord;
}

export interface ExpHistoryEntry {
  id: string;
  date: string;
  amount: number;
  source:
    | "habit"
    | "streak"
    | "achievement"
    | "challenge"
    | "comeback"
    | "quest"
    | "season"
    | "combo";
  label: string;
}

export interface CoinWallet {
  totalCoins: number;
  lifetimeCoinsEarned: number;
  lifetimeCoinsSpent: number;
}

export interface DailyRewardState {
  lastLoginDate: string | null;
  claimedDailyLoginDate: string | null;
  claimedDailyCompletionRewardDate: string | null;
}

export interface ChallengeReward {
  coins: number;
  exp: number;
  titleItemId: string | null;
}

export interface Challenge {
  id: string;
  key: string;
  title: string;
  description: string;
  period: ChallengePeriod;
  type: ChallengeType;
  target: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
  startsAt: string;
  endsAt: string;
  reward: ChallengeReward;
}

/** Reward-free goals. Official weekly and monthly challenges stay on `Challenge`. */
export type PersonalChallengeKind =
  | "completion"
  | "full-finish"
  | "quantity"
  | "counter"
  | "duration"
  | "group"
  | "consistency"
  | "streak";

export interface PersonalChallengeHabitLabel {
  id: string;
  title: string;
}

/**
 * A personal goal. Progress is derived from habit records.
 * Settled fields freeze the result after the end date.
 */
export interface PersonalChallenge {
  id: string;
  name: string;
  description: string;
  kind: PersonalChallengeKind;
  habitIds: string[];
  /** Whole number. Quantity is thousandths. Duration is seconds. Consistency is a percent. */
  target: number;
  unit: string;
  startDate: string;
  endDate: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  settledAt: string | null;
  settledProgress: number | null;
  settledOutcome: "completed" | "expired" | null;
  habitLabels: PersonalChallengeHabitLabel[];
  templateKey: string | null;
  revision: number;
}

export interface AchievementReward {
  coins: number;
  exp: number;
}

export interface Achievement {
  id: string;
  key: string;
  title: string;
  description: string;
  category: "beginner" | "streak" | "completion" | "level" | "shop" | "challenge";
  icon: string;
  unlocked: boolean;
  unlockedAt: string | null;
  reward: AchievementReward;
  rewardedAt: string | null;
}

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  category: ShopCategory;
  rarity: ShopRarity;
  price: number;
  requiredLevel: number;
  requiredFeature: UnlockFeature | null;
  preview: string;
  exclusive: boolean;
  owned: boolean;
  themeVars?: Record<string, string>;
}

export interface EquippedItems {
  titleItemId: string | null;
  frameItemId: string | null;
  avatarItemId: string | null;
  themeItemId: string | null;
}

export interface LevelUnlock {
  id: string;
  feature: UnlockFeature;
  label: string;
  description: string;
  requiredLevel: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface UserProgress {
  totalExp: number;
  level: number;
  currentStreak: number;
  bestStreak: number;
  totalCompletedHabits: number;
  lastCompletedDate: string | null;
  expHistory: ExpHistoryEntry[];
}

export interface UserSettings {
  displayName: string;
  onboardingCompleted: boolean;
  remindersEnabled: boolean;
  reminderTime: string;
}

export interface RewardSystems {
  streakFreezes: number;
  streakShieldDates: string[];
  lastFreezeUsedDate: string | null;
  lastComebackDate: string | null;
  todayCombo: number;
  comboDate: string | null;
  /** Last calendar date whose habit clears are fully applied to EXP/season/comeback/daily. */
  progressSettledThroughDate: string | null;
  /** Lifetime months where the season finale (L30) was claimed. Never reset on month roll. */
  seasonPassCompletions: number;
}

export interface QuestArc {
  id: string;
  key: string;
  chapter: number;
  title: string;
  description: string;
  objectiveType: QuestObjectiveType;
  target: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
  reward: {
    coins: number;
    exp: number;
    unlockThemeId: string | null;
  };
}

export interface SeasonPassReward {
  level: number;
  coins: number;
  exp: number;
  label: string;
}

export interface SeasonPassState {
  seasonKey: string;
  xp: number;
  level: number;
  claimedLevels: number[];
  rewards: SeasonPassReward[];
}

export interface CelebrationEvent {
  id: string;
  kind: CelebrationKind;
  title: string;
  description: string;
  /** Shop item to preview on purchase celebrations. */
  itemId?: string;
}

/** Summary of days that just locked in during resolve. */
export interface SettlementRecap {
  throughDate: string;
  clears: number;
  habitExp: number;
  comboExp: number;
  comboCoins: number;
  comebackExp: number;
  comebackCoins: number;
  perfectDayCoins: number;
  streak: number;
}

export interface HabitQuestData {
  version: number;
  habits: Habit[];
  completions: HabitCompletion[];
  achievements: Achievement[];
  challenges: Challenge[];
  shopItems: ShopItem[];
  equippedItems: EquippedItems;
  wallet: CoinWallet;
  dailyRewards: DailyRewardState;
  levelUnlocks: LevelUnlock[];
  userProgress: UserProgress;
  settings: UserSettings;
  rewardSystems: RewardSystems;
  questArcs: QuestArc[];
  seasonPass: SeasonPassState;
  /** Measured activity that is not itself a rewarded finish. */
  dayProgress?: HabitDayProgress[];
  /** At most one duration timer for the save. */
  activeTimer?: HabitTimerSession | null;
  /** Optional reward-free goals. Missing on older saves. */
  personalChallenges?: PersonalChallenge[];
}

export interface HabitFormValues {
  title: string;
  description: string;
  difficulty: HabitDifficulty;
  recurrence: HabitRecurrence;
  customDays: number[];
  stackAfter: string;
  stackAfterHabitId: string | null;
  cueTime: string | null;
  cueContext: string;
  identityWhy: string;
  desiredFeeling: string;
  tinyVersion: string;
  trackingKind?: TrackingKind;
  /** User-entered target text. Quantity may include a decimal. Duration is minutes. */
  trackingFull?: string;
  trackingMinimum?: string;
  trackingUnit?: string;
  trackingStep?: string;
}

export interface RewardToast {
  id: string;
  type: "warning";
  title: string;
  description: string;
}

export interface FloatingReward {
  id: string;
  kind: "coins" | "exp";
  value: number;
  label: string;
  crit?: boolean;
}
