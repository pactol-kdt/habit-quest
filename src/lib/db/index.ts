import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "~/lib/db/schema";
import { AUTH_RATE_BUCKETS_SQL } from "~/lib/auth/shared-rate-limit";
import {
  PERSONAL_CHALLENGES_SQL,
  PERSONAL_CHALLENGES_USER_INDEX_SQL,
} from "~/lib/db/personal-challenges-sql";
import { generateUid } from "~/lib/v1/generate-uid";

const DEFAULT_DATABASE_URL = "postgresql://postgres@127.0.0.1:5432/habitquest";

function resolveDatabaseUrl() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url || url.startsWith("file:")) {
    return DEFAULT_DATABASE_URL;
  }
  return url;
}

function needsSsl(connectionString: string) {
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (sslMode === "disable" || sslMode === "allow" || sslMode === "prefer") {
      return false;
    }
    if (sslMode === "require" || sslMode === "verify-ca" || sslMode === "verify-full") {
      return true;
    }
    return (
      host.includes("neon.tech") ||
      host.includes("supabase.co") ||
      host.includes("amazonaws.com") ||
      host.endsWith(".pooler.supabase.com")
    );
  } catch {
    return connectionString.includes("sslmode=require");
  }
}

const SCHEMA_REVISION = 18;

type GlobalDb = {
  habitquestPgPool?: Pool;
  habitquestMigrated?: number;
  habitquestMigratePromise?: Promise<ReturnType<typeof createDrizzle>>;
};

const globalForDb = globalThis as typeof globalThis & GlobalDb;

function getPool() {
  if (!globalForDb.habitquestPgPool) {
    const connectionString = resolveDatabaseUrl();
    globalForDb.habitquestPgPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 15_000,
      ssl: needsSsl(connectionString)
        ? { rejectUnauthorized: process.env.DATABASE_SSL_NO_VERIFY !== "true" }
        : undefined,
    });
  }
  return globalForDb.habitquestPgPool;
}

function createDrizzle(pool: Pool) {
  return drizzle(pool, { schema });
}

const pool = getPool();
export const db = createDrizzle(pool);

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(64) NOT NULL DEFAULT '',
    role VARCHAR(16) NOT NULL DEFAULT 'user',
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id VARCHAR(36) PRIMARY KEY NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at VARCHAR(40) NOT NULL,
    created_at VARCHAR(40) NOT NULL
  )`,
  AUTH_RATE_BUCKETS_SQL,
  `CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id VARCHAR(36) PRIMARY KEY NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at VARCHAR(40) NOT NULL,
    created_at VARCHAR(40) NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id)`,
  `CREATE TABLE IF NOT EXISTS save_meta (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 3,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS habitquest_saves (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 3,
    payload TEXT NOT NULL,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS habits (
    id VARCHAR(64) PRIMARY KEY NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    difficulty VARCHAR(16) NOT NULL,
    recurrence VARCHAR(16) NOT NULL,
    custom_days JSONB NOT NULL,
    stack_after TEXT NOT NULL DEFAULT '',
    stack_after_habit_id VARCHAR(64),
    cue_time VARCHAR(8),
    cue_context TEXT NOT NULL DEFAULT '',
    identity_why TEXT NOT NULL DEFAULT '',
    desired_feeling TEXT NOT NULL DEFAULT '',
    tiny_version TEXT NOT NULL DEFAULT '',
    archived_at VARCHAR(40),
    paused_at VARCHAR(40),
    pause_until VARCHAR(10),
    pause_intervals JSONB NOT NULL DEFAULT '[]',
    archive_intervals JSONB NOT NULL DEFAULT '[]',
    schedule_periods JSONB NOT NULL DEFAULT '[]',
    tracking_periods JSONB NOT NULL DEFAULT '[]',
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_habits_user ON habits(user_id)`,
  `CREATE TABLE IF NOT EXISTS habit_completions (
    id VARCHAR(64) PRIMARY KEY NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    habit_id VARCHAR(64) NOT NULL,
    date VARCHAR(10) NOT NULL,
    exp_earned INTEGER NOT NULL,
    streak_bonus_exp INTEGER NOT NULL DEFAULT 0,
    completed_at VARCHAR(40) NOT NULL,
    crit BOOLEAN NOT NULL DEFAULT false,
    minimum BOOLEAN NOT NULL DEFAULT false,
    reflection VARCHAR(16),
    UNIQUE (user_id, habit_id, date)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_completions_user ON habit_completions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_completions_user_date ON habit_completions(user_id, date)`,
  `CREATE TABLE IF NOT EXISTS exp_history (
    id VARCHAR(64) PRIMARY KEY NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date VARCHAR(10) NOT NULL,
    amount INTEGER NOT NULL,
    source VARCHAR(32) NOT NULL,
    label VARCHAR(255) NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_exp_user ON exp_history(user_id)`,
  `CREATE TABLE IF NOT EXISTS wallets (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    total_coins INTEGER NOT NULL DEFAULT 0,
    lifetime_coins_earned INTEGER NOT NULL DEFAULT 0,
    lifetime_coins_spent INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS user_progress (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    total_exp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    current_streak INTEGER NOT NULL DEFAULT 0,
    best_streak INTEGER NOT NULL DEFAULT 0,
    total_completed_habits INTEGER NOT NULL DEFAULT 0,
    last_completed_date VARCHAR(10)
  )`,
  `CREATE TABLE IF NOT EXISTS daily_rewards (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_login_date VARCHAR(10),
    claimed_daily_login_date VARCHAR(10),
    claimed_daily_completion_reward_date VARCHAR(10)
  )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    display_name VARCHAR(64) NOT NULL DEFAULT '',
    onboarding_completed BOOLEAN NOT NULL DEFAULT false,
    reminders_enabled BOOLEAN NOT NULL DEFAULT false,
    reminder_time VARCHAR(8) NOT NULL DEFAULT '06:00',
    reminder_timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    last_push_reminder_date VARCHAR(16)
  )`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY NOT NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id)`,
  `CREATE TABLE IF NOT EXISTS push_reminder_sends (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot_key VARCHAR(24) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (user_id, slot_key)
  )`,
  `CREATE TABLE IF NOT EXISTS equipped_cosmetics (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title_item_id VARCHAR(64),
    frame_item_id VARCHAR(64),
    avatar_item_id VARCHAR(64),
    theme_item_id VARCHAR(64)
  )`,
  `CREATE TABLE IF NOT EXISTS owned_shop_items (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id VARCHAR(64) NOT NULL,
    PRIMARY KEY (user_id, item_id)
  )`,
  `CREATE TABLE IF NOT EXISTS user_achievements (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    achievement_key VARCHAR(64) NOT NULL,
    unlocked BOOLEAN NOT NULL DEFAULT false,
    unlocked_at VARCHAR(40),
    rewarded_at VARCHAR(40),
    PRIMARY KEY (user_id, achievement_key)
  )`,
  `CREATE TABLE IF NOT EXISTS user_challenges (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenge_key VARCHAR(64) NOT NULL,
    starts_at VARCHAR(10) NOT NULL,
    id VARCHAR(64) NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    period VARCHAR(16) NOT NULL,
    type VARCHAR(32) NOT NULL,
    target INTEGER NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    completed BOOLEAN NOT NULL DEFAULT false,
    claimed BOOLEAN NOT NULL DEFAULT false,
    ends_at VARCHAR(10) NOT NULL,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_exp INTEGER NOT NULL DEFAULT 0,
    reward_title_item_id VARCHAR(64),
    PRIMARY KEY (user_id, challenge_key, starts_at)
  )`,
  `CREATE TABLE IF NOT EXISTS user_level_unlocks (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feature VARCHAR(64) NOT NULL,
    unlocked BOOLEAN NOT NULL DEFAULT false,
    unlocked_at VARCHAR(40),
    PRIMARY KEY (user_id, feature)
  )`,
  `CREATE TABLE IF NOT EXISTS reward_systems (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    streak_freezes INTEGER NOT NULL DEFAULT 1,
    streak_shield_dates JSONB NOT NULL,
    last_freeze_used_date VARCHAR(40),
    last_comeback_date VARCHAR(10),
    today_combo INTEGER NOT NULL DEFAULT 0,
    combo_date VARCHAR(10),
    party_code VARCHAR(16),
    party_weekly_target INTEGER NOT NULL DEFAULT 20,
    progress_settled_through_date VARCHAR(10),
    season_pass_completions INTEGER NOT NULL DEFAULT 0,
    weekly_boss_completions INTEGER NOT NULL DEFAULT 0,
    last_counted_boss_week_key VARCHAR(10)
  )`,
  `CREATE TABLE IF NOT EXISTS user_quest_arcs (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quest_key VARCHAR(64) NOT NULL,
    id VARCHAR(64) NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    completed BOOLEAN NOT NULL DEFAULT false,
    claimed BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (user_id, quest_key)
  )`,
  `CREATE TABLE IF NOT EXISTS season_passes (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    season_key VARCHAR(16) NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    claimed_levels JSONB NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS weekly_bosses (
    user_id VARCHAR(36) PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    week_key VARCHAR(10) NOT NULL,
    name VARCHAR(80) NOT NULL,
    max_hp INTEGER NOT NULL,
    current_hp INTEGER NOT NULL,
    defeated BOOLEAN NOT NULL DEFAULT false,
    reward_claimed BOOLEAN NOT NULL DEFAULT false,
    settled_through_date VARCHAR(10)
  )`,
  `CREATE TABLE IF NOT EXISTS catalog_shop_items (
    id VARCHAR(64) PRIMARY KEY NOT NULL,
    name VARCHAR(120) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(16) NOT NULL,
    rarity VARCHAR(16) NOT NULL,
    price INTEGER NOT NULL DEFAULT 0,
    required_level INTEGER NOT NULL DEFAULT 1,
    required_feature VARCHAR(64),
    preview VARCHAR(80) NOT NULL,
    exclusive BOOLEAN NOT NULL DEFAULT false,
    theme_vars JSONB,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true
  )`,
  `CREATE TABLE IF NOT EXISTS catalog_achievements (
    achievement_key VARCHAR(64) PRIMARY KEY NOT NULL,
    id VARCHAR(64) NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(32) NOT NULL,
    icon VARCHAR(40) NOT NULL,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_exp INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true
  )`,
  `CREATE TABLE IF NOT EXISTS catalog_challenges (
    challenge_key VARCHAR(64) PRIMARY KEY NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    period VARCHAR(16) NOT NULL,
    type VARCHAR(32) NOT NULL,
    target INTEGER NOT NULL,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_exp INTEGER NOT NULL DEFAULT 0,
    reward_title_item_id VARCHAR(64),
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true
  )`,
  `CREATE TABLE IF NOT EXISTS catalog_level_unlocks (
    feature VARCHAR(64) PRIMARY KEY NOT NULL,
    id VARCHAR(64) NOT NULL,
    label VARCHAR(120) NOT NULL,
    description TEXT NOT NULL,
    required_level INTEGER NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true
  )`,
  `CREATE TABLE IF NOT EXISTS catalog_quest_arcs (
    quest_key VARCHAR(64) PRIMARY KEY NOT NULL,
    id VARCHAR(64) NOT NULL,
    chapter INTEGER NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    objective_type VARCHAR(32) NOT NULL,
    target INTEGER NOT NULL,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_exp INTEGER NOT NULL DEFAULT 0,
    unlock_theme_id VARCHAR(64),
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true
  )`,
  `CREATE TABLE IF NOT EXISTS catalog_season_rewards (
    level INTEGER PRIMARY KEY NOT NULL,
    coins INTEGER NOT NULL DEFAULT 0,
    exp INTEGER NOT NULL DEFAULT 0,
    label VARCHAR(120) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true
  )`,
  `CREATE TABLE IF NOT EXISTS friendships (
    id VARCHAR(36) PRIMARY KEY NOT NULL,
    user_low_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_high_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requested_by VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(16) NOT NULL,
    blocked_by VARCHAR(36),
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uniq_friendships_pair ON friendships (user_low_id, user_high_id)`,
  `CREATE TABLE IF NOT EXISTS friend_nudges (
    from_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date VARCHAR(10) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (from_user_id, to_user_id, local_date)
  )`,
  `CREATE TABLE IF NOT EXISTS friend_finish_notices (
    from_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date VARCHAR(10) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    seen_at VARCHAR(40),
    PRIMARY KEY (from_user_id, to_user_id, local_date)
  )`,
  `CREATE TABLE IF NOT EXISTS friend_accept_notices (
    from_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at VARCHAR(40) NOT NULL,
    seen_at VARCHAR(40),
    PRIMARY KEY (from_user_id, to_user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS friend_cheers (
    from_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date VARCHAR(10) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    seen_at VARCHAR(40),
    PRIMARY KEY (from_user_id, to_user_id, local_date)
  )`,
  `CREATE TABLE IF NOT EXISTS friend_pet_notices (
    from_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stage VARCHAR(16) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    seen_at VARCHAR(40),
    PRIMARY KEY (from_user_id, to_user_id, stage)
  )`,
  `CREATE TABLE IF NOT EXISTS friend_streak_notices (
    from_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    streak INTEGER NOT NULL,
    local_date VARCHAR(10) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    seen_at VARCHAR(40),
    PRIMARY KEY (from_user_id, to_user_id, streak, local_date)
  )`,
];

async function columnExists(
  client: { query: Pool["query"] },
  table: string,
  column: string,
) {
  const result = await client.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = $1
       AND column_name = $2
     LIMIT 1`,
    [table, column],
  );
  return (result.rowCount ?? 0) > 0;
}

async function runMigrations(database: ReturnType<typeof createDrizzle>) {
  const client = await pool.connect();
  try {
    for (const statement of DDL) {
      await client.query(statement);
    }

    if (!(await columnExists(client, "users", "role"))) {
      await client.query(
        `ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'user'`,
      );
    }

    if (!(await columnExists(client, "users", "uid"))) {
      await client.query(`ALTER TABLE users ADD COLUMN uid VARCHAR(16)`);
    }

    const missingUids = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE uid IS NULL OR uid = ''`,
    );
    if ((missingUids.rowCount ?? 0) > 0) {
      const taken = await client.query<{ uid: string }>(
        `SELECT uid FROM users WHERE uid IS NOT NULL AND uid <> ''`,
      );
      const used = new Set(taken.rows.map((row) => row.uid));
      for (const row of missingUids.rows) {
        let uid = generateUid();
        while (used.has(uid)) {
          uid = generateUid();
        }
        used.add(uid);
        await client.query(`UPDATE users SET uid = $1 WHERE id = $2`, [uid, row.id]);
      }
    }

    if (!(await columnExists(client, "friend_nudges", "seen_at"))) {
      await client.query(`ALTER TABLE friend_nudges ADD COLUMN seen_at VARCHAR(40)`);
    }

    if (!(await columnExists(client, "friendships", "alert_seen_at"))) {
      await client.query(`ALTER TABLE friendships ADD COLUMN alert_seen_at VARCHAR(40)`);
    }

    await client.query(`ALTER TABLE users ALTER COLUMN uid SET NOT NULL`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_users_uid ON users (uid)`);

    if (!(await columnExists(client, "weekly_bosses", "settled_through_date"))) {
      await client.query(
        `ALTER TABLE weekly_bosses ADD COLUMN settled_through_date VARCHAR(10)`,
      );
    }

    if (
      !(await columnExists(client, "reward_systems", "progress_settled_through_date"))
    ) {
      await client.query(
        `ALTER TABLE reward_systems ADD COLUMN progress_settled_through_date VARCHAR(10)`,
      );
    }

    if (
      !(await columnExists(client, "reward_systems", "season_pass_completions"))
    ) {
      await client.query(
        `ALTER TABLE reward_systems ADD COLUMN season_pass_completions INTEGER NOT NULL DEFAULT 0`,
      );
    }

    if (
      !(await columnExists(client, "reward_systems", "weekly_boss_completions"))
    ) {
      await client.query(
        `ALTER TABLE reward_systems ADD COLUMN weekly_boss_completions INTEGER NOT NULL DEFAULT 0`,
      );
    }

    if (
      !(await columnExists(client, "reward_systems", "last_counted_boss_week_key"))
    ) {
      await client.query(
        `ALTER TABLE reward_systems ADD COLUMN last_counted_boss_week_key VARCHAR(10)`,
      );
    }

    if (!(await columnExists(client, "user_settings", "reminder_timezone"))) {
      await client.query(
        `ALTER TABLE user_settings ADD COLUMN reminder_timezone VARCHAR(64) NOT NULL DEFAULT 'UTC'`,
      );
    }

    if (!(await columnExists(client, "user_settings", "last_push_reminder_date"))) {
      await client.query(
        `ALTER TABLE user_settings ADD COLUMN last_push_reminder_date VARCHAR(16)`,
      );
    } else {
      await client.query(
        `ALTER TABLE user_settings ALTER COLUMN last_push_reminder_date TYPE VARCHAR(16)`,
      );
    }

    await client.query(
      `ALTER TABLE user_settings ALTER COLUMN reminder_time SET DEFAULT '06:00'`,
    );
    await client.query(
      `UPDATE user_settings SET reminder_time = '06:00' WHERE reminder_time IS DISTINCT FROM '06:00'`,
    );

    const habitLoopColumns: Array<[string, string]> = [
      ["stack_after", "TEXT NOT NULL DEFAULT ''"],
      ["stack_after_habit_id", "VARCHAR(64)"],
      ["cue_time", "VARCHAR(8)"],
      ["cue_context", "TEXT NOT NULL DEFAULT ''"],
      ["identity_why", "TEXT NOT NULL DEFAULT ''"],
      ["desired_feeling", "TEXT NOT NULL DEFAULT ''"],
      ["tiny_version", "TEXT NOT NULL DEFAULT ''"],
    ];
    for (const [column, definition] of habitLoopColumns) {
      if (!(await columnExists(client, "habits", column))) {
        await client.query(`ALTER TABLE habits ADD COLUMN ${column} ${definition}`);
      }
    }

    // Revision 13 re-runs these ALTERs in processes that already finished revision 12.
    // Missing values stay null/false so older completion rows keep loading.
    if (!(await columnExists(client, "habit_completions", "minimum"))) {
      await client.query(
        `ALTER TABLE habit_completions ADD COLUMN minimum BOOLEAN NOT NULL DEFAULT false`,
      );
    }

    if (!(await columnExists(client, "habit_completions", "reflection"))) {
      await client.query(`ALTER TABLE habit_completions ADD COLUMN reflection VARCHAR(16)`);
    }

    const habitLifecycleColumns: Array<[string, string]> = [
      ["archived_at", "VARCHAR(40)"],
      ["paused_at", "VARCHAR(40)"],
      ["pause_until", "VARCHAR(10)"],
      ["pause_intervals", "JSONB NOT NULL DEFAULT '[]'"],
      ["archive_intervals", "JSONB NOT NULL DEFAULT '[]'"],
      ["schedule_periods", "JSONB NOT NULL DEFAULT '[]'"],
    ];
    for (const [column, definition] of habitLifecycleColumns) {
      if (!(await columnExists(client, "habits", column))) {
        await client.query(`ALTER TABLE habits ADD COLUMN ${column} ${definition}`);
      }
    }

    // Deduplicate then enforce one clear per habit per day.
    try {
      await client.query(`
        DELETE FROM habit_completions c1
        USING habit_completions c2
        WHERE c1.user_id = c2.user_id
          AND c1.habit_id = c2.habit_id
          AND c1.date = c2.date
          AND c1.id > c2.id
      `);
    } catch {
      // Table may not exist yet on first boot.
    }

    try {
      await client.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS uniq_completions_user_habit_date
         ON habit_completions (user_id, habit_id, date)`,
      );
    } catch {
      // Index already exists via table UNIQUE constraint.
    }

    if (!(await columnExists(client, "habits", "tracking_periods"))) {
      await client.query(
        `ALTER TABLE habits ADD COLUMN tracking_periods JSONB NOT NULL DEFAULT '[]'`,
      );
    }
    await client.query(`
      CREATE TABLE IF NOT EXISTS habit_day_progress (
        id VARCHAR(64) PRIMARY KEY NOT NULL,
        user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        habit_id VARCHAR(64) NOT NULL,
        date VARCHAR(10) NOT NULL,
        amount INTEGER NOT NULL,
        tracking_period_id VARCHAR(64) NOT NULL,
        revision INTEGER NOT NULL,
        operation_ids JSONB NOT NULL DEFAULT '[]',
        updated_at VARCHAR(40) NOT NULL,
        UNIQUE (user_id, habit_id, date)
      )
    `);
    if (!(await columnExists(client, "save_meta", "active_timer"))) {
      await client.query(`ALTER TABLE save_meta ADD COLUMN active_timer JSONB`);
    }
    if (!(await columnExists(client, "save_meta", "occurrence_time_zone"))) {
      await client.query(`ALTER TABLE save_meta ADD COLUMN occurrence_time_zone VARCHAR(80)`);
    }
    await client.query(PERSONAL_CHALLENGES_SQL);
    await client.query(PERSONAL_CHALLENGES_USER_INDEX_SQL);

    await client.query(AUTH_RATE_BUCKETS_SQL);
  } finally {
    client.release();
  }

  const { ensureCatalogSeeded } = await import("~/lib/db/catalog-repository");
  await ensureCatalogSeeded(database);
}

/**
 * Applies schema revision 18 before a query borrows a client.
 * Migration connects on its own and releases that client before this function
 * connects, so it does not call withPgClient again. Concurrent callers share
 * one migration promise. A failed migration clears the promise and the next
 * call can retry. After success, later calls skip the schema check.
 */
export async function withPgClient<T>(fn: (client: import("pg").PoolClient) => Promise<T>) {
  await ensureDatabase();
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function ensureDatabase() {
  if (globalForDb.habitquestMigrated === SCHEMA_REVISION) {
    return db;
  }

  if (!globalForDb.habitquestMigratePromise) {
    globalForDb.habitquestMigratePromise = (async () => {
      await runMigrations(db);
      globalForDb.habitquestMigrated = SCHEMA_REVISION;
      return db;
    })().catch((error) => {
      globalForDb.habitquestMigratePromise = undefined;
      throw error;
    });
  }

  return globalForDb.habitquestMigratePromise;
}
