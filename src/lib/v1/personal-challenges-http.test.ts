import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { createTestPool } from "../db/test-pool.ts";
import { dateKeyInTimeZone } from "../../../packages/shared/src/habit-tracking.ts";
import { createSeedData } from "../../../packages/shared/src/seed.ts";
import { getTodayDateKey } from "../../../packages/shared/src/utils.ts";
import { generateUid } from "./generate-uid.ts";

const ORIGIN = process.env.HABITQUEST_TEST_ORIGIN ?? "http://127.0.0.1:3001";

function authSecret() {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  return "dev-only-change-me-habitquest-secret-key";
}

async function send(method: string, path: string, cookie: string | null, body?: unknown) {
  const headers: Record<string, string> = {};
  if (cookie) {
    headers.cookie = cookie;
  }
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  const response = await fetch(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json()) as {
    ok?: boolean;
    error?: string;
    challenges?: Array<{ id: string; revision: number }>;
    scores?: Array<{ challengeId: string; progress: number; status: string }>;
  };
  return { status: response.status, payload };
}

describe("authenticated personal challenges", () => {
  it("scores from habit records, rejects bad input, and does not pay the wallet", async () => {
    const pool = createTestPool(2);
    const client = await pool.connect();
    const today = getTodayDateKey();
    const zone = ["UTC", "Asia/Manila", "America/New_York"].find(
      (entry) => dateKeyInTimeZone(new Date(), entry) === today,
    );
    assert.ok(zone);
    const end = new Date(`${today}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    const endDate = end.toISOString().slice(0, 10);
    const ownerId = randomUUID();
    const otherId = randomUUID();

    async function openAccount(userId: string) {
      const now = new Date().toISOString();
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(`${token}:${authSecret()}`).digest("hex");
      await client.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'not-a-login', 'Personal', $3, 'user', $4, $4)`,
        [userId, `hq210-${userId.slice(0, 8)}@example.invalid`, generateUid(), now],
      );
      await client.query(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), userId, tokenHash, new Date(Date.now() + 86400000).toISOString(), now],
      );
      return `habitquest_session=${token}`;
    }

    try {
      const owner = await openAccount(ownerId);
      const other = await openAccount(otherId);
      assert.equal((await send("POST", "/api/v1/saves", owner, { payload: createSeedData() })).status, 200);
      assert.equal((await send("POST", "/api/v1/saves", other, { payload: createSeedData() })).status, 200);
      const before = await client.query(
        `SELECT wallets.total_coins, user_progress.total_exp
         FROM wallets JOIN user_progress ON user_progress.user_id = wallets.user_id
         WHERE wallets.user_id = $1`,
        [ownerId],
      );

      const createdHabit = await send("POST", "/api/v1/habits", owner, {
        title: "Read",
        description: "",
        difficulty: "easy",
        recurrence: "daily",
        customDays: [],
        stackAfter: "",
        stackAfterHabitId: null,
        cueTime: null,
        cueContext: "",
        identityWhy: "",
        desiredFeeling: "",
        tinyVersion: "One page",
      });
      assert.equal(createdHabit.status, 201, createdHabit.payload.error);
      const habitId = (createdHabit.payload as { habitId?: string }).habitId;
      assert.ok(habitId);

      const anonymous = await send("POST", "/api/v1/personal-challenges", null, { name: "Nope" });
      assert.equal(anonymous.status, 401);

      const invalid = await send("POST", "/api/v1/personal-challenges", owner, {
        name: "",
        kind: "completion",
        habitIds: [habitId],
        target: 1,
        startDate: today,
        endDate,
        timeZone: zone,
      });
      assert.equal(invalid.status, 400);

      const unknownZone = await send("POST", "/api/v1/personal-challenges", owner, {
        name: "Bad zone",
        kind: "completion",
        habitIds: [habitId],
        target: 1,
        startDate: today,
        endDate,
        timeZone: "Not/AZone",
      });
      assert.equal(unknownZone.status, 400);

      const id = "pc_http_001";
      const body = {
        id,
        name: "Read this week",
        kind: "completion",
        habitIds: [habitId],
        target: 1,
        startDate: today,
        endDate,
        timeZone: zone,
      };
      const created = await send("POST", "/api/v1/personal-challenges", owner, body);
      assert.equal(created.status, 201, created.payload.error);
      const replay = await send("POST", "/api/v1/personal-challenges", owner, body);
      assert.equal(replay.status, 201, replay.payload.error);
      const rows = await client.query(`SELECT id FROM personal_challenges WHERE user_id = $1`, [ownerId]);
      assert.equal(rows.rows.length, 1);

      const afterCreate = await client.query(
        `SELECT wallets.total_coins, user_progress.total_exp
         FROM wallets JOIN user_progress ON user_progress.user_id = wallets.user_id
         WHERE wallets.user_id = $1`,
        [ownerId],
      );
      assert.equal(afterCreate.rows[0].total_coins, before.rows[0].total_coins);
      assert.equal(afterCreate.rows[0].total_exp, before.rows[0].total_exp);

      const finished = await send("POST", `/api/v1/habits/${habitId}/complete`, owner, {
        dateKey: today,
        minimum: false,
        timeZone: zone,
      });
      assert.equal(finished.status, 200, finished.payload.error);
      const afterFinish = await client.query(
        `SELECT wallets.total_coins, user_progress.total_exp
         FROM wallets JOIN user_progress ON user_progress.user_id = wallets.user_id
         WHERE wallets.user_id = $1`,
        [ownerId],
      );
      assert.ok(Number(afterFinish.rows[0].total_exp) > Number(before.rows[0].total_exp));
      const listed = await send("GET", `/api/v1/personal-challenges?timeZone=${encodeURIComponent(zone!)}`, owner);
      assert.equal(listed.status, 200, listed.payload.error);
      assert.equal(listed.payload.scores?.[0]?.progress, 1);
      assert.equal(listed.payload.scores?.[0]?.status, "reached");

      const foreign = await send("POST", `/api/v1/personal-challenges/${id}/cancel`, other, { timeZone: zone });
      assert.equal(foreign.payload.ok, false);

      for (let index = 0; index < 5; index += 1) {
        const extra = await send("POST", "/api/v1/personal-challenges", owner, {
          ...body,
          id: `pc_http_${index}`,
          name: `Extra ${index}`,
        });
        if (index < 4) {
          assert.equal(extra.status, 201, extra.payload.error);
        } else {
          assert.equal(extra.status, 409);
        }
      }

      const paid = await client.query(
        `SELECT wallets.total_coins, user_progress.total_exp
         FROM wallets JOIN user_progress ON user_progress.user_id = wallets.user_id
         WHERE wallets.user_id = $1`,
        [ownerId],
      );
      assert.equal(paid.rows[0].total_coins, afterFinish.rows[0].total_coins);
      assert.equal(paid.rows[0].total_exp, afterFinish.rows[0].total_exp);
    } finally {
      await client.query(`DELETE FROM users WHERE id = ANY($1::varchar[])`, [[ownerId, otherId]]);
      client.release();
      await pool.end();
    }
  });

  it("accepts one of two simultaneous creates at the open limit", async () => {
    const pool = createTestPool(2);
    const client = await pool.connect();
    const today = getTodayDateKey();
    const zone = ["UTC", "Asia/Manila", "America/New_York"].find(
      (entry) => dateKeyInTimeZone(new Date(), entry) === today,
    );
    assert.ok(zone);
    const end = new Date(`${today}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    const endDate = end.toISOString().slice(0, 10);
    const ownerId = randomUUID();
    try {
      const now = new Date().toISOString();
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(`${token}:${authSecret()}`).digest("hex");
      await client.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'not-a-login', 'Personal', $3, 'user', $4, $4)`,
        [ownerId, `hq210-race-${ownerId.slice(0, 8)}@example.invalid`, generateUid(), now],
      );
      await client.query(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), ownerId, tokenHash, new Date(Date.now() + 86400000).toISOString(), now],
      );
      const cookie = `habitquest_session=${token}`;
      assert.equal((await send("POST", "/api/v1/saves", cookie, { payload: createSeedData() })).status, 200);
      const createdHabit = await send("POST", "/api/v1/habits", cookie, {
        title: "Read",
        description: "",
        difficulty: "easy",
        recurrence: "daily",
        customDays: [],
        stackAfter: "",
        stackAfterHabitId: null,
        cueTime: null,
        cueContext: "",
        identityWhy: "",
        desiredFeeling: "",
        tinyVersion: "One page",
      });
      assert.equal(createdHabit.status, 201, createdHabit.payload.error);
      const habitId = (createdHabit.payload as { habitId?: string }).habitId;
      assert.ok(habitId);
      const sharedId = "pc_race_same1";
      const replay = await Promise.all([
        send("POST", "/api/v1/personal-challenges", cookie, {
          id: sharedId,
          name: "Same request",
          kind: "completion",
          habitIds: [habitId],
          target: 2,
          startDate: today,
          endDate,
          timeZone: zone,
        }),
        send("POST", "/api/v1/personal-challenges", cookie, {
          id: sharedId,
          name: "Same request",
          kind: "completion",
          habitIds: [habitId],
          target: 2,
          startDate: today,
          endDate,
          timeZone: zone,
        }),
      ]);
      assert.deepEqual(replay.map((entry) => entry.status).sort(), [201, 201]);
      for (let index = 0; index < 3; index += 1) {
        const extra = await send("POST", "/api/v1/personal-challenges", cookie, {
          id: `pc_race_fill${index}`,
          name: `Fill ${index}`,
          kind: "completion",
          habitIds: [habitId],
          target: 2,
          startDate: today,
          endDate,
          timeZone: zone,
        });
        assert.equal(extra.status, 201, extra.payload.error);
      }
      const raced = await Promise.all([
        send("POST", "/api/v1/personal-challenges", cookie, {
          id: "pc_race_left01",
          name: "Left",
          kind: "completion",
          habitIds: [habitId],
          target: 2,
          startDate: today,
          endDate,
          timeZone: zone,
        }),
        send("POST", "/api/v1/personal-challenges", cookie, {
          id: "pc_race_right1",
          name: "Right",
          kind: "completion",
          habitIds: [habitId],
          target: 2,
          startDate: today,
          endDate,
          timeZone: zone,
        }),
      ]);
      assert.deepEqual(raced.map((entry) => entry.status).sort(), [201, 409]);
      const rows = await client.query(`SELECT id FROM personal_challenges WHERE user_id = $1`, [ownerId]);
      assert.equal(rows.rows.length, 5);
    } finally {
      await client.query(`DELETE FROM users WHERE id = $1`, [ownerId]);
      client.release();
      await pool.end();
    }
  });
});
