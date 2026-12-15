import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import {
  PERSONAL_CHALLENGES_SQL,
  PERSONAL_CHALLENGES_USER_INDEX_SQL,
} from "./personal-challenges-sql.ts";
import { createTestPool } from "./test-pool.ts";

describe("personal challenge schema", () => {
  it("creates the table twice and leaves an existing save in place", async () => {
    const pool = createTestPool(2);
    const client = await pool.connect();
    const userId = randomUUID();
    const habitId = `habit-${userId.slice(0, 8)}`;
    const now = "2026-01-01T00:00:00.000Z";
    try {
      await client.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'not-a-login', 'Keep', $3, 'user', $4, $4)`,
        [userId, `hq210-schema-${userId.slice(0, 8)}@example.invalid`, userId.slice(0, 8), now],
      );
      await client.query(
        `INSERT INTO habits (
           id, user_id, title, description, difficulty, recurrence, custom_days, stack_after,
           cue_context, identity_why, desired_feeling, tiny_version, created_at, updated_at
         ) VALUES ($1, $2, 'Read', '', 'easy', 'daily', '[]', '', '', '', '', '', $3, $3)`,
        [habitId, userId, now],
      );
      await client.query(
        `INSERT INTO save_meta (user_id, version, updated_at) VALUES ($1, 4, $2)`,
        [userId, now],
      );
      await client.query(PERSONAL_CHALLENGES_SQL);
      await client.query(PERSONAL_CHALLENGES_USER_INDEX_SQL);
      await client.query(
        `INSERT INTO personal_challenges (
           id, user_id, name, description, kind, habit_ids, target, unit, start_date, end_date,
           created_at, updated_at, habit_labels, revision
         ) VALUES ($1, $2, 'Read', '', 'completion', $3::jsonb, 3, '', '2026-12-15', '2026-12-21', $4, $4, $5::jsonb, 1)`,
        [userId.slice(0, 8).padEnd(8, "a"), userId, JSON.stringify([habitId]), now, JSON.stringify([{ id: habitId, title: "Read" }])],
      );
      await client.query(PERSONAL_CHALLENGES_SQL);
      await client.query(PERSONAL_CHALLENGES_USER_INDEX_SQL);
      const meta = await client.query(`SELECT version, updated_at FROM save_meta WHERE user_id = $1`, [userId]);
      const habit = await client.query(`SELECT title FROM habits WHERE id = $1`, [habitId]);
      const challenge = await client.query(`SELECT name, revision FROM personal_challenges WHERE user_id = $1`, [userId]);
      assert.equal(meta.rows[0].version, 4);
      assert.equal(meta.rows[0].updated_at, now);
      assert.equal(habit.rows[0].title, "Read");
      assert.equal(challenge.rows.length, 1);
      assert.equal(challenge.rows[0].revision, 1);
    } finally {
      await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
      client.release();
      await pool.end();
    }
  });
});
