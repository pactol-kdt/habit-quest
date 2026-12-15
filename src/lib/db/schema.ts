import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: varchar("id", { length: 36 }).primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  displayName: varchar("display_name", { length: 64 }).notNull().default(""),
  uid: varchar("uid", { length: 16 }).notNull().unique(),
  role: varchar("role", { length: 16 }).notNull().default("user"),
  createdAt: varchar("created_at", { length: 40 }).notNull(),
  updatedAt: varchar("updated_at", { length: 40 }).notNull(),
});

export const sessions = pgTable("sessions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 128 }).notNull().unique(),
  expiresAt: varchar("expires_at", { length: 40 }).notNull(),
  createdAt: varchar("created_at", { length: 40 }).notNull(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 128 }).notNull().unique(),
  expiresAt: varchar("expires_at", { length: 40 }).notNull(),
  createdAt: varchar("created_at", { length: 40 }).notNull(),
});

/** Presence / version marker for normalized saves. */
export const saveMeta = pgTable("save_meta", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  version: integer("version").notNull().default(4),
  updatedAt: varchar("updated_at", { length: 40 }).notNull(),
  occurrenceTimeZone: varchar("occurrence_time_zone", { length: 80 }),
  activeTimer: jsonb("active_timer").$type<{
    id: string;
    habitId: string;
    date: string;
    status: "running" | "paused";
    runningSince: string | null;
    accumulatedSeconds: number;
    revision: number;
  } | null>(),
});

/** Legacy JSON blob — kept only for one-time migration into rows. */
export const habitquestSaves = pgTable("habitquest_saves", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  version: integer("version").notNull().default(3),
  payload: text("payload").notNull(),
  updatedAt: varchar("updated_at", { length: 40 }).notNull(),
});

export const habits = pgTable("habits", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull(),
  difficulty: varchar("difficulty", { length: 16 }).notNull(),
  recurrence: varchar("recurrence", { length: 16 }).notNull(),
  customDays: jsonb("custom_days").$type<number[]>().notNull(),
  stackAfter: text("stack_after").notNull().default(""),
  stackAfterHabitId: varchar("stack_after_habit_id", { length: 64 }),
  cueTime: varchar("cue_time", { length: 8 }),
  cueContext: text("cue_context").notNull().default(""),
  identityWhy: text("identity_why").notNull().default(""),
  desiredFeeling: text("desired_feeling").notNull().default(""),
  tinyVersion: text("tiny_version").notNull().default(""),
  archivedAt: varchar("archived_at", { length: 40 }),
  pausedAt: varchar("paused_at", { length: 40 }),
  pauseUntil: varchar("pause_until", { length: 10 }),
  pauseIntervals: jsonb("pause_intervals")
    .$type<Array<{ id: string; startedOn: string; endedOn: string | null }>>()
    .notNull()
    .default([]),
  archiveIntervals: jsonb("archive_intervals")
    .$type<Array<{ id: string; startedOn: string; endedOn: string | null }>>()
    .notNull()
    .default([]),
  schedulePeriods: jsonb("schedule_periods")
    .$type<
      Array<{
        id: string;
        effectiveFrom: string;
        recurrence: "daily" | "weekly" | "custom";
        customDays: number[];
        certainty: "recorded";
      }>
    >()
    .notNull()
    .default([]),
  trackingPeriods: jsonb("tracking_periods")
    .$type<
      Array<{
        id: string;
        effectiveFrom: string;
        kind: "simple" | "quantity" | "counter" | "duration";
        fullTarget: number;
        minimumTarget: number | null;
        unit: string;
        step: number;
      }>
    >()
    .notNull()
    .default([]),
  createdAt: varchar("created_at", { length: 40 }).notNull(),
  updatedAt: varchar("updated_at", { length: 40 }).notNull(),
});

export const personalChallenges = pgTable("personal_challenges", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 80 }).notNull(),
  description: varchar("description", { length: 300 }).notNull().default(""),
  kind: varchar("kind", { length: 32 }).notNull(),
  habitIds: jsonb("habit_ids").$type<string[]>().notNull(),
  target: integer("target").notNull(),
  unit: varchar("unit", { length: 40 }).notNull().default(""),
  startDate: varchar("start_date", { length: 10 }).notNull(),
  endDate: varchar("end_date", { length: 10 }).notNull(),
  createdAt: varchar("created_at", { length: 40 }).notNull(),
  updatedAt: varchar("updated_at", { length: 40 }).notNull(),
  cancelledAt: varchar("cancelled_at", { length: 40 }),
  settledAt: varchar("settled_at", { length: 40 }),
  settledProgress: integer("settled_progress"),
  settledOutcome: varchar("settled_outcome", { length: 16 }),
  habitLabels: jsonb("habit_labels").$type<{ id: string; title: string }[]>().notNull(),
  templateKey: varchar("template_key", { length: 32 }),
  revision: integer("revision").notNull(),
});

export const habitDayProgress = pgTable(
  "habit_day_progress",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    habitId: varchar("habit_id", { length: 64 }).notNull(),
    date: varchar("date", { length: 10 }).notNull(),
    amount: integer("amount").notNull(),
    trackingPeriodId: varchar("tracking_period_id", { length: 64 }).notNull(),
    revision: integer("revision").notNull(),
    operationIds: jsonb("operation_ids").$type<string[]>().notNull().default([]),
    updatedAt: varchar("updated_at", { length: 40 }).notNull(),
  },
  (table) => [
    uniqueIndex("uniq_progress_user_habit_date").on(table.userId, table.habitId, table.date),
  ],
);

export const habitCompletions = pgTable(
  "habit_completions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    habitId: varchar("habit_id", { length: 64 }).notNull(),
    date: varchar("date", { length: 10 }).notNull(),
    expEarned: integer("exp_earned").notNull(),
    streakBonusExp: integer("streak_bonus_exp").notNull().default(0),
    completedAt: varchar("completed_at", { length: 40 }).notNull(),
    crit: boolean("crit").notNull().default(false),
    minimum: boolean("minimum").notNull().default(false),
    reflection: varchar("reflection", { length: 16 }),
  },
  (table) => [
    uniqueIndex("uniq_completions_user_habit_date").on(
      table.userId,
      table.habitId,
      table.date,
    ),
  ],
);

export const expHistory = pgTable("exp_history", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date", { length: 10 }).notNull(),
  amount: integer("amount").notNull(),
  source: varchar("source", { length: 32 }).notNull(),
  label: varchar("label", { length: 255 }).notNull(),
});

export const wallets = pgTable("wallets", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  totalCoins: integer("total_coins").notNull().default(0),
  lifetimeCoinsEarned: integer("lifetime_coins_earned").notNull().default(0),
  lifetimeCoinsSpent: integer("lifetime_coins_spent").notNull().default(0),
});

export const userProgress = pgTable("user_progress", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  totalExp: integer("total_exp").notNull().default(0),
  level: integer("level").notNull().default(1),
  currentStreak: integer("current_streak").notNull().default(0),
  bestStreak: integer("best_streak").notNull().default(0),
  totalCompletedHabits: integer("total_completed_habits").notNull().default(0),
  lastCompletedDate: varchar("last_completed_date", { length: 10 }),
});

export const dailyRewards = pgTable("daily_rewards", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  lastLoginDate: varchar("last_login_date", { length: 10 }),
  claimedDailyLoginDate: varchar("claimed_daily_login_date", { length: 10 }),
  claimedDailyCompletionRewardDate: varchar("claimed_daily_completion_reward_date", {
    length: 10,
  }),
});

export const userSettings = pgTable("user_settings", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  displayName: varchar("display_name", { length: 64 }).notNull().default(""),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  remindersEnabled: boolean("reminders_enabled").notNull().default(false),
  reminderTime: varchar("reminder_time", { length: 8 }).notNull().default("06:00"),
  reminderTimezone: varchar("reminder_timezone", { length: 64 }).notNull().default("UTC"),
  lastPushReminderDate: varchar("last_push_reminder_date", { length: 16 }),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: varchar("created_at", { length: 40 }).notNull(),
  updatedAt: varchar("updated_at", { length: 40 }).notNull(),
});

export const pushReminderSends = pgTable(
  "push_reminder_sends",
  {
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slotKey: varchar("slot_key", { length: 24 }).notNull(),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.slotKey] })],
);

export const equippedCosmetics = pgTable("equipped_cosmetics", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  titleItemId: varchar("title_item_id", { length: 64 }),
  frameItemId: varchar("frame_item_id", { length: 64 }),
  avatarItemId: varchar("avatar_item_id", { length: 64 }),
  themeItemId: varchar("theme_item_id", { length: 64 }),
});

export const ownedShopItems = pgTable(
  "owned_shop_items",
  {
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 64 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.itemId] })],
);

export const userAchievements = pgTable(
  "user_achievements",
  {
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    achievementKey: varchar("achievement_key", { length: 64 }).notNull(),
    unlocked: boolean("unlocked").notNull().default(false),
    unlockedAt: varchar("unlocked_at", { length: 40 }),
    rewardedAt: varchar("rewarded_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.achievementKey] })],
);

export const userChallenges = pgTable(
  "user_challenges",
  {
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    challengeKey: varchar("challenge_key", { length: 64 }).notNull(),
    startsAt: varchar("starts_at", { length: 10 }).notNull(),
    id: varchar("id", { length: 64 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    description: text("description").notNull(),
    period: varchar("period", { length: 16 }).notNull(),
    type: varchar("type", { length: 32 }).notNull(),
    target: integer("target").notNull(),
    progress: integer("progress").notNull().default(0),
    completed: boolean("completed").notNull().default(false),
    claimed: boolean("claimed").notNull().default(false),
    endsAt: varchar("ends_at", { length: 10 }).notNull(),
    rewardCoins: integer("reward_coins").notNull().default(0),
    rewardExp: integer("reward_exp").notNull().default(0),
    rewardTitleItemId: varchar("reward_title_item_id", { length: 64 }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.challengeKey, table.startsAt] })],
);

export const userLevelUnlocks = pgTable(
  "user_level_unlocks",
  {
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    feature: varchar("feature", { length: 64 }).notNull(),
    unlocked: boolean("unlocked").notNull().default(false),
    unlockedAt: varchar("unlocked_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.feature] })],
);

export const rewardSystems = pgTable("reward_systems", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  streakFreezes: integer("streak_freezes").notNull().default(1),
  streakShieldDates: jsonb("streak_shield_dates").$type<string[]>().notNull(),
  lastFreezeUsedDate: varchar("last_freeze_used_date", { length: 40 }),
  lastComebackDate: varchar("last_comeback_date", { length: 10 }),
  todayCombo: integer("today_combo").notNull().default(0),
  comboDate: varchar("combo_date", { length: 10 }),
  partyCode: varchar("party_code", { length: 16 }),
  partyWeeklyTarget: integer("party_weekly_target").notNull().default(20),
  progressSettledThroughDate: varchar("progress_settled_through_date", { length: 10 }),
  seasonPassCompletions: integer("season_pass_completions").notNull().default(0),
  weeklyBossCompletions: integer("weekly_boss_completions").notNull().default(0),
  lastCountedBossWeekKey: varchar("last_counted_boss_week_key", { length: 10 }),
});

export const userQuestArcs = pgTable(
  "user_quest_arcs",
  {
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questKey: varchar("quest_key", { length: 64 }).notNull(),
    id: varchar("id", { length: 64 }).notNull(),
    progress: integer("progress").notNull().default(0),
    completed: boolean("completed").notNull().default(false),
    claimed: boolean("claimed").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.userId, table.questKey] })],
);

export const seasonPasses = pgTable("season_passes", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  seasonKey: varchar("season_key", { length: 16 }).notNull(),
  xp: integer("xp").notNull().default(0),
  level: integer("level").notNull().default(1),
  claimedLevels: jsonb("claimed_levels").$type<number[]>().notNull(),
});

export const weeklyBosses = pgTable("weekly_bosses", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  weekKey: varchar("week_key", { length: 10 }).notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  maxHp: integer("max_hp").notNull(),
  currentHp: integer("current_hp").notNull(),
  defeated: boolean("defeated").notNull().default(false),
  rewardClaimed: boolean("reward_claimed").notNull().default(false),
  settledThroughDate: varchar("settled_through_date", { length: 10 }),
});

/** Global shop catalog (not per-user). */
export const catalogShopItems = pgTable("catalog_shop_items", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 16 }).notNull(),
  rarity: varchar("rarity", { length: 16 }).notNull(),
  price: integer("price").notNull().default(0),
  requiredLevel: integer("required_level").notNull().default(1),
  requiredFeature: varchar("required_feature", { length: 64 }),
  preview: varchar("preview", { length: 80 }).notNull(),
  exclusive: boolean("exclusive").notNull().default(false),
  themeVars: jsonb("theme_vars").$type<Record<string, string> | null>(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const catalogAchievements = pgTable("catalog_achievements", {
  key: varchar("achievement_key", { length: 64 }).primaryKey(),
  id: varchar("id", { length: 64 }).notNull(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 32 }).notNull(),
  icon: varchar("icon", { length: 40 }).notNull(),
  rewardCoins: integer("reward_coins").notNull().default(0),
  rewardExp: integer("reward_exp").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const catalogChallenges = pgTable("catalog_challenges", {
  key: varchar("challenge_key", { length: 64 }).primaryKey(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull(),
  period: varchar("period", { length: 16 }).notNull(),
  type: varchar("type", { length: 32 }).notNull(),
  target: integer("target").notNull(),
  rewardCoins: integer("reward_coins").notNull().default(0),
  rewardExp: integer("reward_exp").notNull().default(0),
  rewardTitleItemId: varchar("reward_title_item_id", { length: 64 }),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const catalogLevelUnlocks = pgTable("catalog_level_unlocks", {
  feature: varchar("feature", { length: 64 }).primaryKey(),
  id: varchar("id", { length: 64 }).notNull(),
  label: varchar("label", { length: 120 }).notNull(),
  description: text("description").notNull(),
  requiredLevel: integer("required_level").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const catalogQuestArcs = pgTable("catalog_quest_arcs", {
  key: varchar("quest_key", { length: 64 }).primaryKey(),
  id: varchar("id", { length: 64 }).notNull(),
  chapter: integer("chapter").notNull(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull(),
  objectiveType: varchar("objective_type", { length: 32 }).notNull(),
  target: integer("target").notNull(),
  rewardCoins: integer("reward_coins").notNull().default(0),
  rewardExp: integer("reward_exp").notNull().default(0),
  unlockThemeId: varchar("unlock_theme_id", { length: 64 }),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const friendships = pgTable(
  "friendships",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userLowId: varchar("user_low_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userHighId: varchar("user_high_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requestedBy: varchar("requested_by", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 }).notNull(),
    blockedBy: varchar("blocked_by", { length: 36 }),
    alertSeenAt: varchar("alert_seen_at", { length: 40 }),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
    updatedAt: varchar("updated_at", { length: 40 }).notNull(),
  },
  (table) => [uniqueIndex("uniq_friendships_pair").on(table.userLowId, table.userHighId)],
);

export const friendNudges = pgTable(
  "friend_nudges",
  {
    fromUserId: varchar("from_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: varchar("to_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localDate: varchar("local_date", { length: 10 }).notNull(),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
    seenAt: varchar("seen_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.fromUserId, table.toUserId, table.localDate] })],
);

export const friendFinishNotices = pgTable(
  "friend_finish_notices",
  {
    fromUserId: varchar("from_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: varchar("to_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localDate: varchar("local_date", { length: 10 }).notNull(),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
    seenAt: varchar("seen_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.fromUserId, table.toUserId, table.localDate] })],
);

export const friendAcceptNotices = pgTable(
  "friend_accept_notices",
  {
    fromUserId: varchar("from_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: varchar("to_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
    seenAt: varchar("seen_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.fromUserId, table.toUserId] })],
);

export const friendCheers = pgTable(
  "friend_cheers",
  {
    fromUserId: varchar("from_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: varchar("to_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localDate: varchar("local_date", { length: 10 }).notNull(),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
    seenAt: varchar("seen_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.fromUserId, table.toUserId, table.localDate] })],
);

export const friendPetNotices = pgTable(
  "friend_pet_notices",
  {
    fromUserId: varchar("from_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: varchar("to_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stage: varchar("stage", { length: 16 }).notNull(),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
    seenAt: varchar("seen_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.fromUserId, table.toUserId, table.stage] })],
);

export const friendStreakNotices = pgTable(
  "friend_streak_notices",
  {
    fromUserId: varchar("from_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: varchar("to_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    streak: integer("streak").notNull(),
    localDate: varchar("local_date", { length: 10 }).notNull(),
    createdAt: varchar("created_at", { length: 40 }).notNull(),
    seenAt: varchar("seen_at", { length: 40 }),
  },
  (table) => [primaryKey({ columns: [table.fromUserId, table.toUserId, table.streak, table.localDate] })],
);

export const catalogSeasonRewards = pgTable("catalog_season_rewards", {
  level: integer("level").primaryKey(),
  coins: integer("coins").notNull().default(0),
  exp: integer("exp").notNull().default(0),
  label: varchar("label", { length: 120 }).notNull(),
  active: boolean("active").notNull().default(true),
});

export type DbUser = typeof users.$inferSelect;
export type DbSession = typeof sessions.$inferSelect;
export type DbHabitQuestSave = typeof habitquestSaves.$inferSelect;
