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
      "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM habits) AS habits, (SELECT count(*) FROM habit_completions) AS completions",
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
        "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM habits) AS habits, (SELECT count(*) FROM habit_completions) AS completions",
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
