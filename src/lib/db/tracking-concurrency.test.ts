import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { createTestPool } from "./test-pool.ts";

function barrier(parties: number) {
  let arrived = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    arrived += 1;
    if (arrived >= parties) {
      release();
    }
    return gate;
  };
}

describe("v0.20.1 PostgreSQL tracking races", () => {
  it("keeps one increment when two revisions race, then accepts the retried second increment", async () => {
    const pool = createTestPool(4);
    const setup = await pool.connect();
    const userId = randomUUID();
    const habitId = `habit-${userId.slice(0, 8)}`;
    const progressId = `progress-${userId.slice(0, 8)}`;
    const email = `hq201-race-${userId.slice(0, 8)}@example.invalid`;
    try {
      await setup.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'not-a-login', 'Race', $3, 'user', $4, $4)`,
        [userId, email, userId.slice(0, 8), new Date().toISOString()],
      );
      await setup.query(
        `INSERT INTO habits (
           id, user_id, title, description, difficulty, recurrence, custom_days, stack_after,
           cue_context, identity_why, desired_feeling, tiny_version, created_at, updated_at
         ) VALUES ($1, $2, 'Pages', '', 'easy', 'daily', '[]', '', '', '', '', '', $3, $3)`,
        [habitId, userId, new Date().toISOString()],
      );
      await setup.query(
        `INSERT INTO habit_day_progress (
           id, user_id, habit_id, date, amount, tracking_period_id, revision, operation_ids, updated_at
         ) VALUES ($1, $2, $3, '2026-06-15', 0, 'period', 0, '[]', $4)`,
        [progressId, userId, habitId, new Date().toISOString()],
      );

      const first = await pool.connect();
      const second = await pool.connect();
      try {
        await first.query("BEGIN");
        await second.query("BEGIN");
        await first.query("SET LOCAL lock_timeout = '5s'");
        await second.query("SET LOCAL lock_timeout = '5s'");
        const seen = await first.query("SELECT revision, amount FROM habit_day_progress WHERE id = $1", [progressId]);
        await second.query("SELECT revision, amount FROM habit_day_progress WHERE id = $1", [progressId]);
        const ready = barrier(2);
        const left = (async () => {
          await ready();
          const result = await first.query(
            `UPDATE habit_day_progress
             SET amount = amount + 1000, revision = revision + 1, operation_ids = $2::jsonb, updated_at = $3
             WHERE id = $1 AND revision = $4
             RETURNING amount, revision`,
            [progressId, JSON.stringify(["18:a"]), new Date().toISOString(), seen.rows[0].revision],
          );
          await first.query("COMMIT");
          return result;
        })();
        const right = (async () => {
          await ready();
          const result = await second.query(
            `UPDATE habit_day_progress
             SET amount = amount + 1000, revision = revision + 1, operation_ids = $2::jsonb, updated_at = $3
             WHERE id = $1 AND revision = $4
             RETURNING amount, revision`,
            [progressId, JSON.stringify(["18:b"]), new Date().toISOString(), seen.rows[0].revision],
          );
          await second.query("COMMIT");
          return result;
        })();
        const [leftResult, rightResult] = await Promise.all([left, right]);
        const applied = [leftResult.rowCount ?? 0, rightResult.rowCount ?? 0].sort();
        assert.deepEqual(applied, [0, 1]);
        const stored = await setup.query("SELECT amount, revision FROM habit_day_progress WHERE id = $1", [progressId]);
        assert.equal(stored.rows[0].amount, 1000);
        assert.equal(stored.rows[0].revision, 1);

        const retry = await setup.query(
          `UPDATE habit_day_progress
           SET amount = amount + 1000, revision = revision + 1, operation_ids = $2::jsonb, updated_at = $3
           WHERE id = $1 AND revision = 1
           RETURNING amount, revision`,
          [progressId, JSON.stringify(["19:b", "18:a"]), new Date().toISOString()],
        );
        assert.equal(retry.rows[0].amount, 2000);
        assert.equal(retry.rows[0].revision, 2);
      } finally {
        first.release();
        second.release();
      }

      await setup.query("BEGIN");
      await setup.query(
        `INSERT INTO habit_completions (
           id, user_id, habit_id, date, exp_earned, streak_bonus_exp, completed_at, crit, minimum
         ) VALUES ($1, $2, $3, '2026-06-15', 10, 0, $4, false, false)`,
        [`completion-${userId.slice(0, 8)}`, userId, habitId, new Date().toISOString()],
      );
      await setup.query("ROLLBACK");
      const rolled = await setup.query(
        "SELECT count(*)::int AS n FROM habit_completions WHERE user_id = $1",
        [userId],
      );
      assert.equal(rolled.rows[0].n, 0);

      const completionA = pool.connect();
      const completionB = pool.connect();
      const clientA = await completionA;
      const clientB = await completionB;
      try {
        const inserts = [clientA, clientB].map((client, index) =>
          client.query(
            `INSERT INTO habit_completions (
               id, user_id, habit_id, date, exp_earned, streak_bonus_exp, completed_at, crit, minimum
             ) VALUES ($1, $2, $3, '2026-06-15', 10, 0, $4, false, false)`,
            [`completion-${index}-${userId.slice(0, 8)}`, userId, habitId, new Date().toISOString()],
          ),
        );
        const results = await Promise.allSettled(inserts);
        const successes = results.filter((result) => result.status === "fulfilled");
        assert.equal(successes.length, 1);
        const count = await setup.query(
          "SELECT count(*)::int AS n, coalesce(sum(exp_earned), 0)::int AS exp FROM habit_completions WHERE user_id = $1",
          [userId],
        );
        assert.equal(count.rows[0].n, 1);
        assert.equal(count.rows[0].exp, 10);
      } finally {
        clientA.release();
        clientB.release();
      }
    } finally {
      await setup.query("DELETE FROM users WHERE id = $1", [userId]);
      setup.release();
      await pool.end();
    }
  });

  it("adds the occurrence timezone column twice without rewriting an existing save", async () => {
    const pool = createTestPool(1);
    const client = await pool.connect();
    const userId = randomUUID();
    const email = `hq201-zone-${userId.slice(0, 8)}@example.invalid`;
    try {
      await client.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'not-a-login', 'Zone', $3, 'user', $4, $4)`,
        [userId, email, userId.slice(0, 8), "2026-01-01T00:00:00.000Z"],
      );
      await client.query(
        `INSERT INTO save_meta (user_id, version, updated_at) VALUES ($1, 4, '2026-01-01T00:00:00.000Z')`,
        [userId],
      );
      await client.query("ALTER TABLE save_meta ADD COLUMN IF NOT EXISTS occurrence_time_zone VARCHAR(80)");
      await client.query("ALTER TABLE save_meta ADD COLUMN IF NOT EXISTS occurrence_time_zone VARCHAR(80)");
      const row = await client.query(
        "SELECT version, updated_at, occurrence_time_zone FROM save_meta WHERE user_id = $1",
        [userId],
      );
      assert.equal(row.rows[0].version, 4);
      assert.equal(row.rows[0].updated_at, "2026-01-01T00:00:00.000Z");
      assert.equal(row.rows[0].occurrence_time_zone, null);
    } finally {
      await client.query("DELETE FROM users WHERE id = $1", [userId]);
      client.release();
      await pool.end();
    }
  });
});
