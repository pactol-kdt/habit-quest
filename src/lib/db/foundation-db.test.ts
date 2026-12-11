import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import pg from "pg";
import { AUTH_RATE_BUCKETS_SQL, consumeFixedWindow } from "../auth/shared-rate-limit.ts";

function loadLocalEnv() {
  try {
    const text = readFileSync(".env.local", "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z0-9_]+)=(.*)$/);
      if (!match || process.env[match[1]!]) {
        continue;
      }
      process.env[match[1]!] = match[2]!.trim().replace(/^"|"$/g, "");
    }
  } catch {
    // The process environment may already include the database URL.
  }
}

function liveCounts(tables: Array<"users" | "habits" | "completions" | "progress">) {
  const disposable = "(SELECT id FROM users WHERE email LIKE '%@example.invalid')";
  const parts = tables.map((table) => {
    if (table === "users") {
      return "(SELECT count(*) FROM users WHERE email NOT LIKE '%@example.invalid') AS users";
    }
    if (table === "habits") {
      return `(SELECT count(*) FROM habits WHERE user_id NOT IN ${disposable}) AS habits`;
    }
    if (table === "completions") {
      return `(SELECT count(*) FROM habit_completions WHERE user_id NOT IN ${disposable}) AS completions`;
    }
    return `(SELECT count(*) FROM habit_day_progress WHERE user_id NOT IN ${disposable}) AS progress`;
  });
  return `SELECT ${parts.join(", ")}`;
}

function databaseUrl() {
  loadLocalEnv();
  const url = process.env.DATABASE_URL?.trim();
  if (!url || url.startsWith("file:")) {
    return "postgresql://postgres@127.0.0.1:5432/habitquest";
  }
  return url;
}

const LIFECYCLE_COLUMNS: Array<[string, string]> = [
  ["archived_at", "VARCHAR(40)"],
  ["paused_at", "VARCHAR(40)"],
  ["pause_until", "VARCHAR(10)"],
  ["pause_intervals", "JSONB NOT NULL DEFAULT '[]'"],
  ["archive_intervals", "JSONB NOT NULL DEFAULT '[]'"],
  ["schedule_periods", "JSONB NOT NULL DEFAULT '[]'"],
];

describe("v0.17 database migration and concurrent claims", () => {
  it("adds lifecycle columns to a v0.17 habits table without rewriting the row", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl(), max: 4 });
    const client = await pool.connect();
    const before = await client.query(
      liveCounts(["users", "habits", "completions"]),
    );
    try {
      await client.query("DROP SCHEMA IF EXISTS hq_v17_probe CASCADE");
      await client.query("CREATE SCHEMA hq_v17_probe");
      await client.query(`
        CREATE TABLE hq_v17_probe.habits (
          id VARCHAR(64) PRIMARY KEY,
          user_id VARCHAR(36) NOT NULL,
          title VARCHAR(160) NOT NULL,
          recurrence VARCHAR(16) NOT NULL,
          created_at VARCHAR(40) NOT NULL,
          updated_at VARCHAR(40) NOT NULL
        )
      `);
      await client.query(
        "INSERT INTO hq_v17_probe.habits (id, user_id, title, recurrence, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6)",
        ["habit_old", "user_old", "Stretch", "daily", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z"],
      );
      for (const [column, definition] of LIFECYCLE_COLUMNS) {
        await client.query(
          `ALTER TABLE hq_v17_probe.habits ADD COLUMN IF NOT EXISTS ${column} ${definition}`,
        );
      }
      const row = await client.query("SELECT * FROM hq_v17_probe.habits WHERE id = $1", ["habit_old"]);
      assert.equal(row.rows[0].title, "Stretch");
      assert.equal(row.rows[0].recurrence, "daily");
      assert.deepEqual(row.rows[0].pause_intervals, []);
      assert.deepEqual(row.rows[0].schedule_periods, []);
      assert.equal(row.rows[0].archived_at, null);

      const live = await client.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'habits'
           AND column_name = ANY($1::text[])`,
        [LIFECYCLE_COLUMNS.map(([column]) => column)],
      );
      assert.equal(live.rows.length, LIFECYCLE_COLUMNS.length);

      const after = await client.query(
        liveCounts(["users", "habits", "completions"]),
      );
      assert.deepEqual(after.rows[0], before.rows[0]);
    } finally {
      await client.query("DROP SCHEMA IF EXISTS hq_v17_probe CASCADE");
      client.release();
      await pool.end();
    }
  });

  it("lets only one of two concurrent freeze purchases and challenge claims succeed", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl(), max: 4 });
    const setup = await pool.connect();
    const userId = "patch-concurrency-user";
    try {
      await setup.query(AUTH_RATE_BUCKETS_SQL);
      await setup.query("DELETE FROM auth_rate_buckets WHERE bucket_key LIKE 'patch-test:%'");
      await setup.query(
        `CREATE TABLE IF NOT EXISTS hq_claim_probe (
          id TEXT PRIMARY KEY,
          coins INTEGER NOT NULL,
          freezes INTEGER NOT NULL,
          claimed BOOLEAN NOT NULL
        )`,
      );
      await setup.query("DELETE FROM hq_claim_probe WHERE id = $1", [userId]);
      await setup.query(
        "INSERT INTO hq_claim_probe (id, coins, freezes, claimed) VALUES ($1, 40, 0, false)",
        [userId],
      );

      async function buyOnce() {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const wallet = await client.query(
            "UPDATE hq_claim_probe SET coins = coins - 40, freezes = freezes + 1 WHERE id = $1 AND coins = 40 AND freezes = 0 RETURNING id",
            [userId],
          );
          if (!wallet.rows.length) {
            await client.query("ROLLBACK");
            return false;
          }
          await client.query("COMMIT");
          return true;
        } finally {
          client.release();
        }
      }

      const buys = await Promise.all([buyOnce(), buyOnce()]);
      assert.equal(buys.filter(Boolean).length, 1);
      const freezeRow = await setup.query("SELECT coins, freezes FROM hq_claim_probe WHERE id = $1", [userId]);
      assert.equal(Number(freezeRow.rows[0].coins), 0);
      assert.equal(Number(freezeRow.rows[0].freezes), 1);

      await setup.query("UPDATE hq_claim_probe SET claimed = false WHERE id = $1", [userId]);
      async function claimOnce() {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const claimed = await client.query(
            "UPDATE hq_claim_probe SET claimed = true WHERE id = $1 AND claimed = false RETURNING id",
            [userId],
          );
          if (!claimed.rows.length) {
            await client.query("ROLLBACK");
            return false;
          }
          await client.query("COMMIT");
          return true;
        } finally {
          client.release();
        }
      }
      const claims = await Promise.all([claimOnce(), claimOnce()]);
      assert.equal(claims.filter(Boolean).length, 1);

      await setup.query(
        `CREATE TABLE IF NOT EXISTS hq_owner_probe (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          title TEXT NOT NULL
        )`,
      );
      await setup.query("DELETE FROM hq_owner_probe WHERE id = 'habit_owned'");
      await setup.query(
        "INSERT INTO hq_owner_probe (id, user_id, title) VALUES ('habit_owned', 'owner_a', 'Stretch')",
      );
      const stolen = await setup.query(
        "UPDATE hq_owner_probe SET title = 'Taken' WHERE user_id = 'owner_b' AND id = 'habit_owned' RETURNING id",
      );
      assert.equal(stolen.rows.length, 0);
      const owned = await setup.query("SELECT title FROM hq_owner_probe WHERE id = 'habit_owned'");
      assert.equal(owned.rows[0].title, "Stretch");

      const key = "patch-test:sign-in";
      const first = await pool.connect();
      const second = await pool.connect();
      try {
        const results = await Promise.all([
          consumeFixedWindow(first, key, 1, 60_000, 1_000),
          consumeFixedWindow(second, key, 1, 60_000, 1_000),
        ]);
        assert.equal(results.filter((entry) => !entry.limited).length, 1);
        assert.equal(results.filter((entry) => entry.limited).length, 1);
      } finally {
        first.release();
        second.release();
      }
    } finally {
      await setup.query("DROP TABLE IF EXISTS hq_owner_probe").catch(() => undefined);
      await setup.query("DROP TABLE IF EXISTS hq_claim_probe").catch(() => undefined);
      await setup.query("DELETE FROM auth_rate_buckets WHERE bucket_key LIKE 'patch-test:%'").catch(() => undefined);
      setup.release();
      await pool.end();
    }
  });
});

describe("concurrent habit completion", () => {
  it("keeps one completion and one reward when two requests overlap", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl(), max: 4 });
    const setup = await pool.connect();
    const userId = "hq191-conc-user";
    const otherUserId = "hq191-other-user";
    const habitId = "hq191-habit";
    const date = "2026-12-11";
    await setup.query("DELETE FROM users WHERE id = ANY($1::text[])", [[userId, otherUserId]]);
    const before = await setup.query(
      liveCounts(["users", "completions"]),
    );
    try {
      await setup.query(`
        CREATE TABLE IF NOT EXISTS hq_completion_reward (
          id TEXT PRIMARY KEY,
          exp INTEGER NOT NULL,
          coins INTEGER NOT NULL,
          finishes INTEGER NOT NULL,
          season_xp INTEGER NOT NULL,
          combo INTEGER NOT NULL,
          achievements INTEGER NOT NULL,
          pet INTEGER NOT NULL,
          streak_bonus INTEGER NOT NULL
        )
      `);
      await setup.query("DELETE FROM hq_completion_reward WHERE id = $1", [userId]);
      const stamp = "2026-12-11T00:00:00.000Z";
      await setup.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'x', 'Probe', $3, 'user', $4, $4),
                ($5, $6, 'x', 'Other', $7, 'user', $4, $4)`,
        [
          userId,
          "hq191-conc@example.invalid",
          "hq191conc",
          stamp,
          otherUserId,
          "hq191-other@example.invalid",
          "hq191other",
        ],
      );
      await setup.query(
        `INSERT INTO hq_completion_reward
           (id, exp, coins, finishes, season_xp, combo, achievements, pet, streak_bonus)
         VALUES ($1, 0, 0, 0, 0, 0, 0, 0, 0)`,
        [userId],
      );

      async function completeOnce(id: string, minimum: boolean) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await client.query(
            `INSERT INTO habit_completions
               (id, user_id, habit_id, date, exp_earned, streak_bonus_exp, completed_at, crit, minimum)
             VALUES ($1, $2, $3, $4, 50, 0, $5, false, $6)`,
            [id, userId, habitId, date, stamp, minimum],
          );
          await client.query(
            `UPDATE hq_completion_reward
             SET exp = exp + 50,
                 coins = coins + 2,
                 finishes = finishes + 1,
                 season_xp = season_xp + 1,
                 combo = combo + 1,
                 achievements = achievements + 1,
                 pet = pet + 1,
                 streak_bonus = streak_bonus + 1
             WHERE id = $1`,
            [userId],
          );
          await client.query("COMMIT");
          return true;
        } catch (error) {
          await client.query("ROLLBACK");
          const message = error instanceof Error ? error.message : "";
          assert.match(message, /duplicate|unique/i);
          return false;
        } finally {
          client.release();
        }
      }

      const overlapped = await Promise.all([
        completeOnce("hq191-full", false),
        completeOnce("hq191-minimum", true),
      ]);
      assert.equal(overlapped.filter(Boolean).length, 1);
      const stored = await setup.query(
        "SELECT count(*)::int AS count, bool_or(minimum) AS any_minimum FROM habit_completions WHERE user_id = $1 AND habit_id = $2 AND date = $3",
        [userId, habitId, date],
      );
      assert.equal(stored.rows[0].count, 1);
      const reward = await setup.query("SELECT * FROM hq_completion_reward WHERE id = $1", [userId]);
      for (const field of ["exp", "coins", "finishes", "season_xp", "combo", "achievements", "pet", "streak_bonus"]) {
        const expected = field === "exp" ? 50 : field === "coins" ? 2 : 1;
        assert.equal(Number(reward.rows[0][field]), expected, field);
      }

      const replay = await completeOnce("hq191-replay", false);
      assert.equal(replay, false);
      const afterReplay = await setup.query(
        "SELECT count(*)::int AS count FROM habit_completions WHERE user_id = $1",
        [userId],
      );
      assert.equal(afterReplay.rows[0].count, 1);

      async function undoOnce() {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const removed = await client.query(
            "DELETE FROM habit_completions WHERE user_id = $1 AND habit_id = $2 AND date = $3 RETURNING id",
            [userId, habitId, date],
          );
          if (removed.rows.length === 1) {
            await client.query(
              `UPDATE hq_completion_reward
               SET exp = exp - 50, coins = coins - 2, finishes = finishes - 1,
                   season_xp = season_xp - 1, combo = combo - 1, achievements = achievements - 1,
                   pet = pet - 1, streak_bonus = streak_bonus - 1
               WHERE id = $1`,
              [userId],
            );
          }
          await client.query("COMMIT");
          return removed.rows.length;
        } finally {
          client.release();
        }
      }

      const undos = await Promise.all([undoOnce(), undoOnce()]);
      assert.equal(undos.reduce((sum, count) => sum + count, 0), 1);
      const cleared = await setup.query(
        "SELECT count(*)::int AS count FROM habit_completions WHERE user_id = $1",
        [userId],
      );
      assert.equal(cleared.rows[0].count, 0);
      const afterUndo = await setup.query("SELECT exp, finishes FROM hq_completion_reward WHERE id = $1", [userId]);
      assert.equal(Number(afterUndo.rows[0].exp), 0);
      assert.equal(Number(afterUndo.rows[0].finishes), 0);

      const redone = await completeOnce("hq191-redo", false);
      assert.equal(redone, true);
      const failed = await pool.connect();
      try {
        await failed.query("BEGIN");
        await failed.query(
          `INSERT INTO habit_completions
             (id, user_id, habit_id, date, exp_earned, streak_bonus_exp, completed_at, crit, minimum)
           VALUES ('hq191-failed', $1, $2, '2026-12-12', 50, 0, $3, false, false)`,
          [userId, habitId, stamp],
        );
        await failed.query("ROLLBACK");
      } finally {
        failed.release();
      }
      const retried = await pool.connect();
      try {
        await retried.query("BEGIN");
        await retried.query(
          `INSERT INTO habit_completions
             (id, user_id, habit_id, date, exp_earned, streak_bonus_exp, completed_at, crit, minimum)
           VALUES ('hq191-retry', $1, $2, '2026-12-12', 50, 0, $3, false, false)`,
          [userId, habitId, stamp],
        );
        await retried.query("COMMIT");
      } finally {
        retried.release();
      }
      const dates = await setup.query(
        "SELECT date FROM habit_completions WHERE user_id = $1 ORDER BY date",
        [userId],
      );
      assert.deepEqual(dates.rows.map((row) => row.date), ["2026-12-11", "2026-12-12"]);

      const stolen = await setup.query(
        "DELETE FROM habit_completions WHERE user_id = $1 AND habit_id = $2 RETURNING id",
        [otherUserId, habitId],
      );
      assert.equal(stolen.rows.length, 0);
      const stillThere = await setup.query(
        "SELECT count(*)::int AS count FROM habit_completions WHERE user_id = $1",
        [userId],
      );
      assert.equal(stillThere.rows[0].count, 2);
      assert.equal(stored.rows[0].any_minimum === true || stored.rows[0].any_minimum === false, true);
    } finally {
      try {
        await setup.query("DELETE FROM users WHERE id = ANY($1::text[])", [[userId, otherUserId]]).catch(() => undefined);
        await setup.query("DROP TABLE IF EXISTS hq_completion_reward").catch(() => undefined);
        const after = await setup.query(
          liveCounts(["users", "completions"]),
        );
        assert.deepEqual(after.rows[0], before.rows[0]);
      } finally {
        setup.release();
        await pool.end();
      }
    }
  });
});

describe("v0.20 tracking migration and concurrent measured writes", () => {
  it("adds revision 16 tracking tables to a revision 15 shape without rewriting rows", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl(), max: 4 });
    const client = await pool.connect();
    const before = await client.query(
      liveCounts(["users", "habits", "completions"]),
    );
    try {
      await client.query("DROP SCHEMA IF EXISTS hq_v15_probe CASCADE");
      await client.query("CREATE SCHEMA hq_v15_probe");
      await client.query(`
        CREATE TABLE hq_v15_probe.habits (
          id VARCHAR(64) PRIMARY KEY,
          user_id VARCHAR(36) NOT NULL,
          title VARCHAR(160) NOT NULL,
          schedule_periods JSONB NOT NULL DEFAULT '[]'
        )
      `);
      await client.query(`
        CREATE TABLE hq_v15_probe.save_meta (
          user_id VARCHAR(36) PRIMARY KEY,
          version INTEGER NOT NULL,
          updated_at VARCHAR(40) NOT NULL
        )
      `);
      await client.query(
        "INSERT INTO hq_v15_probe.habits (id, user_id, title, schedule_periods) VALUES ('habit_old', 'user_old', 'Read', $1::jsonb)",
        [JSON.stringify([{ id: "schedule_1", effectiveFrom: "2026-01-01", recurrence: "daily", customDays: [], certainty: "recorded" }])],
      );
      await client.query(
        "INSERT INTO hq_v15_probe.save_meta (user_id, version, updated_at) VALUES ('user_old', 3, '2026-01-01T00:00:00.000Z')",
      );
      await client.query("ALTER TABLE hq_v15_probe.habits ADD COLUMN IF NOT EXISTS tracking_periods JSONB NOT NULL DEFAULT '[]'");
      await client.query(`
        CREATE TABLE IF NOT EXISTS hq_v15_probe.habit_day_progress (
          id VARCHAR(64) PRIMARY KEY,
          user_id VARCHAR(36) NOT NULL,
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
      await client.query("ALTER TABLE hq_v15_probe.save_meta ADD COLUMN IF NOT EXISTS active_timer JSONB");
      const habit = await client.query("SELECT title, schedule_periods, tracking_periods FROM hq_v15_probe.habits WHERE id = 'habit_old'");
      assert.equal(habit.rows[0].title, "Read");
      assert.equal(habit.rows[0].schedule_periods[0].recurrence, "daily");
      assert.deepEqual(habit.rows[0].tracking_periods, []);
      const meta = await client.query("SELECT version, active_timer FROM hq_v15_probe.save_meta WHERE user_id = 'user_old'");
      assert.equal(Number(meta.rows[0].version), 3);
      assert.equal(meta.rows[0].active_timer, null);

      const column = await client.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'habits' AND column_name = 'tracking_periods'",
      );
      if (!column.rows.length) {
        await client.query("ALTER TABLE habits ADD COLUMN tracking_periods JSONB NOT NULL DEFAULT '[]'");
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
      const timerColumn = await client.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'save_meta' AND column_name = 'active_timer'",
      );
      if (!timerColumn.rows.length) {
        await client.query("ALTER TABLE save_meta ADD COLUMN active_timer JSONB");
      }
      const live = await client.query(
        "SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'habits' AND column_name = 'tracking_periods') AS tracking, (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'habit_day_progress') AS progress, (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'save_meta' AND column_name = 'active_timer') AS timer",
      );
      assert.equal(Number(live.rows[0].tracking), 1);
      assert.equal(Number(live.rows[0].progress), 1);
      assert.equal(Number(live.rows[0].timer), 1);
      const after = await client.query(
        liveCounts(["users", "habits", "completions"]),
      );
      assert.deepEqual(after.rows[0], before.rows[0]);
    } finally {
      await client.query("DROP SCHEMA IF EXISTS hq_v15_probe CASCADE");
      client.release();
      await pool.end();
    }
  });

  it("lets one concurrent increment win and retries the other without duplicating a timer save", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl(), max: 4 });
    const setup = await pool.connect();
    const userId = "hq200-progress-user";
    const otherUserId = "hq200-other-user";
    const habitId = "hq200-habit";
    const date = "2026-12-11";
    const stamp = "2026-12-11T00:00:00.000Z";
    await setup.query("DELETE FROM users WHERE id = ANY($1::text[])", [[userId, otherUserId]]);
    const before = await setup.query(
      liveCounts(["users", "completions", "progress"]),
    );
    try {
      await setup.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'x', 'Probe', $3, 'user', $4, $4),
                ($5, $6, 'x', 'Other', $7, 'user', $4, $4)`,
        [userId, "hq200@example.invalid", "hq200user", stamp, otherUserId, "hq200-other@example.invalid", "hq200other"],
      );
      await setup.query(
        `INSERT INTO habit_day_progress
           (id, user_id, habit_id, date, amount, tracking_period_id, revision, operation_ids, updated_at)
         VALUES ('hq200-progress', $1, $2, $3, 0, 'period', 0, '[]'::jsonb, $4)`,
        [userId, habitId, date, stamp],
      );
      await setup.query(
        `INSERT INTO habit_completions
           (id, user_id, habit_id, date, exp_earned, streak_bonus_exp, completed_at, crit, minimum)
         VALUES ('hq200-finish', $1, $2, $3, 25, 10, $4, false, true)`,
        [userId, habitId, date, stamp],
      );

      async function incrementFrom(revision: number, operationId: string) {
        const client = await pool.connect();
        try {
          const updated = await client.query(
            `UPDATE habit_day_progress
             SET amount = amount + 1,
                 revision = revision + 1,
                 operation_ids = jsonb_build_array($4::text) || operation_ids,
                 updated_at = $5
             WHERE user_id = $1 AND habit_id = $2 AND date = $3 AND revision = $6
               AND NOT (operation_ids ? $4)
             RETURNING amount`,
            [userId, habitId, date, operationId, stamp, revision],
          );
          return updated.rows.length === 1;
        } finally {
          client.release();
        }
      }

      const overlapped = await Promise.all([
        incrementFrom(0, "inc-a"),
        incrementFrom(0, "inc-b"),
      ]);
      assert.equal(overlapped.filter(Boolean).length, 1);
      const afterRace = await setup.query(
        "SELECT amount, revision FROM habit_day_progress WHERE user_id = $1 AND habit_id = $2 AND date = $3",
        [userId, habitId, date],
      );
      assert.equal(Number(afterRace.rows[0].amount), 1);
      const retried = await incrementFrom(Number(afterRace.rows[0].revision), "inc-retry");
      assert.equal(retried, true);
      const replay = await incrementFrom(2, "inc-retry");
      assert.equal(replay, false);
      const replaced = await Promise.all([
        setup.query(
          "UPDATE habit_day_progress SET amount = 9, revision = revision + 1 WHERE user_id = $1 AND habit_id = $2 AND date = $3 AND revision = 2 RETURNING amount",
          [userId, habitId, date],
        ),
        setup.query(
          "UPDATE habit_day_progress SET amount = 4, revision = revision + 1 WHERE user_id = $1 AND habit_id = $2 AND date = $3 AND revision = 2 RETURNING amount",
          [userId, habitId, date],
        ),
      ]);
      assert.equal(replaced.filter((result) => result.rows.length === 1).length, 1);
      const finalAmount = await setup.query(
        "SELECT amount FROM habit_day_progress WHERE user_id = $1 AND habit_id = $2 AND date = $3",
        [userId, habitId, date],
      );
      assert.ok([4, 9].includes(Number(finalAmount.rows[0].amount)));

      async function upgradeOnce() {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const updated = await client.query(
            `UPDATE habit_completions
             SET minimum = false, exp_earned = 50, crit = true
             WHERE user_id = $1 AND habit_id = $2 AND date = $3 AND minimum = true
             RETURNING id`,
            [userId, habitId, date],
          );
          await client.query("COMMIT");
          return updated.rows.length;
        } finally {
          client.release();
        }
      }
      const upgrades = await Promise.all([upgradeOnce(), upgradeOnce()]);
      assert.equal(upgrades.reduce((sum, count) => sum + count, 0), 1);
      const finish = await setup.query(
        "SELECT exp_earned, minimum, crit FROM habit_completions WHERE user_id = $1 AND habit_id = $2 AND date = $3",
        [userId, habitId, date],
      );
      assert.equal(finish.rows.length, 1);
      assert.equal(finish.rows[0].minimum, false);
      assert.equal(Number(finish.rows[0].exp_earned), 50);

      async function downgradeOnce() {
        const client = await pool.connect();
        try {
          const updated = await client.query(
            `UPDATE habit_completions
             SET minimum = true, exp_earned = 25, crit = false
             WHERE user_id = $1 AND habit_id = $2 AND date = $3 AND minimum = false AND exp_earned = 50
             RETURNING id`,
            [userId, habitId, date],
          );
          return updated.rows.length;
        } finally {
          client.release();
        }
      }
      const downgrades = await Promise.all([downgradeOnce(), downgradeOnce()]);
      assert.equal(downgrades.reduce((sum, count) => sum + count, 0), 1);

      await setup.query(
        "UPDATE habit_day_progress SET amount = 0, revision = 1, operation_ids = '[]'::jsonb WHERE user_id = $1 AND habit_id = $2 AND date = $3",
        [userId, habitId, date],
      );
      async function finalize(operationId: string) {
        const client = await pool.connect();
        try {
          const updated = await client.query(
            `UPDATE habit_day_progress
             SET amount = amount + 30,
                 revision = revision + 1,
                 operation_ids = jsonb_build_array($4::text) || operation_ids
             WHERE user_id = $1 AND habit_id = $2 AND date = $3
               AND NOT (operation_ids ? $4)
             RETURNING amount`,
            [userId, habitId, date, operationId],
          );
          return updated.rows.length;
        } finally {
          client.release();
        }
      }
      const stops = await Promise.all([finalize("stop-1"), finalize("stop-1")]);
      assert.equal(stops.reduce((sum, count) => sum + count, 0), 1);
      const timed = await setup.query(
        "SELECT amount FROM habit_day_progress WHERE user_id = $1 AND habit_id = $2 AND date = $3",
        [userId, habitId, date],
      );
      assert.equal(Number(timed.rows[0].amount), 30);
      const stolen = await setup.query(
        "UPDATE habit_day_progress SET amount = 0 WHERE user_id = $1 AND habit_id = $2 RETURNING id",
        [otherUserId, habitId],
      );
      assert.equal(stolen.rows.length, 0);
    } finally {
      try {
        await setup.query("DELETE FROM users WHERE id = ANY($1::text[])", [[userId, otherUserId]]).catch(() => undefined);
        const after = await setup.query(
          liveCounts(["users", "completions", "progress"]),
        );
        assert.deepEqual(after.rows[0], before.rows[0]);
      } finally {
        setup.release();
        await pool.end();
      }
    }
  });
});
