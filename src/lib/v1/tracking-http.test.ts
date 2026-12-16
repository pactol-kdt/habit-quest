import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTestPool } from "../db/test-pool.ts";
import { dateKeyInTimeZone } from "../../../packages/shared/src/habit-tracking.ts";
import { createSeedData } from "../../../packages/shared/src/seed.ts";
import { getTodayDateKey } from "../../../packages/shared/src/utils.ts";
import { generateUid } from "./generate-uid.ts";

const ORIGIN = process.env.HABITQUEST_TEST_ORIGIN ?? "http://127.0.0.1:3001";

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

function authSecret() {
  loadLocalEnv();
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  return "dev-only-change-me-habitquest-secret-key";
}

function habitForm(title: string, tracking: Record<string, string>) {
  return {
    title,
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
    tinyVersion: "",
    ...tracking,
  };
}

async function post(path: string, cookie: string | null, body: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie) {
    headers.cookie = cookie;
  }
  const response = await fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as {
    ok?: boolean;
    status?: string;
    error?: string;
    habitId?: string;
    habit?: { trackingPeriods?: Array<{ kind?: string }> };
    dayProgress?: Array<{ amount?: number; operationIds?: string[] }>;
    activeTimer?: { timeZone?: string; status?: string } | null;
    completion?: { minimum?: boolean; expEarned?: number };
  };
  return { status: response.status, payload };
}

describe("authenticated measured HTTP mutations", () => {
  it("records progress, rejects stale retries and other owners, and runs a timer", async () => {
    const stamp = Date.now();
    const ownerEmail = `hq201-owner-${stamp}@example.invalid`;
    const otherEmail = `hq201-other-${stamp}@example.invalid`;
    const today = getTodayDateKey();
    const pool = createTestPool(1);
    const client = await pool.connect();
    async function openAccount(email: string) {
      const now = new Date().toISOString();
      const userId = randomUUID();
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(`${token}:${authSecret()}`).digest("hex");
      await client.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'user', $6, $6)`,
        [userId, email, "not-a-login", "Probe", generateUid(), now],
      );
      await client.query(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), userId, tokenHash, new Date(Date.now() + 86400000).toISOString(), now],
      );
      return `habitquest_session=${token}`;
    }
    try {
      const owner = await openAccount(ownerEmail);
      const other = await openAccount(otherEmail);
      const ownerSave = await post("/api/v1/saves", owner, { payload: createSeedData() });
      assert.equal(ownerSave.status, 200, ownerSave.payload.error);
      const otherSave = await post("/api/v1/saves", other, { payload: createSeedData() });
      assert.equal(otherSave.status, 200, otherSave.payload.error);

      const created = await post("/api/v1/habits", owner, habitForm("Read pages", {
        trackingKind: "quantity",
        trackingFull: "2",
        trackingMinimum: "1",
        trackingUnit: "pages",
        trackingStep: "1",
      }));
      assert.equal(created.status, 201, created.payload.error);
      const habitId = created.payload.habitId;
      assert.ok(habitId);
      assert.equal(created.payload.habit?.trackingPeriods?.[0]?.kind, "quantity");

      const anonymous = await post(`/api/v1/habits/${habitId}/progress`, null, {
        dateKey: today,
        op: "increment",
        operationId: "1:anon",
      });
      assert.equal(anonymous.status, 401);

      const foreign = await post(`/api/v1/habits/${habitId}/progress`, other, {
        dateKey: today,
        op: "increment",
        operationId: "1:other",
      });
      assert.equal(foreign.payload.ok, false);
      assert.match(foreign.payload.error ?? "", /not found/i);

      const first = await post(`/api/v1/habits/${habitId}/progress`, owner, {
        dateKey: today,
        op: "increment",
        operationId: "1:pages",
        expectedRevision: 0,
      });
      assert.equal(first.status, 200, first.payload.error);
      assert.equal(first.payload.dayProgress?.[0]?.amount, 1000);

      const replay = await post(`/api/v1/habits/${habitId}/progress`, owner, {
        dateKey: today,
        op: "increment",
        operationId: "1:pages",
        expectedRevision: 1,
      });
      assert.equal(replay.status, 200, replay.payload.error);

      const stale = await post(`/api/v1/habits/${habitId}/progress`, owner, {
        dateKey: today,
        op: "increment",
        operationId: "1:forgotten",
        expectedRevision: 1,
      });
      assert.equal(stale.payload.ok, false);
      assert.match(stale.payload.error ?? "", /too old/i);

      const tooEarly = await post(`/api/v1/habits/${habitId}/complete`, owner, {
        dateKey: today,
        minimum: false,
        timeZone: "Asia/Manila",
      });
      assert.equal(tooEarly.payload.ok, false);

      const minimum = await post(`/api/v1/habits/${habitId}/complete`, owner, {
        dateKey: today,
        minimum: true,
        timeZone: "Asia/Manila",
      });
      assert.equal(minimum.status, 200, minimum.payload.error);

      const second = await post(`/api/v1/habits/${habitId}/progress`, owner, {
        dateKey: today,
        op: "increment",
        operationId: "2:pages",
        expectedRevision: 1,
      });
      assert.equal(second.status, 200, second.payload.error);
      assert.equal(second.payload.dayProgress?.[0]?.amount, 2000);

      const upgrade = await post(`/api/v1/habits/${habitId}/upgrade`, owner, {
        dateKey: today,
        timeZone: "Asia/Manila",
      });
      assert.equal(upgrade.status, 200, upgrade.payload.error);

      const past = await post(`/api/v1/habits/${habitId}/progress`, owner, {
        dateKey: "2020-01-01",
        op: "increment",
        operationId: "3:pages",
        timeZone: "Asia/Manila",
      });
      assert.equal(past.payload.ok, false);
      assert.match(past.payload.error ?? "", /today|settled/i);

      const duration = await post("/api/v1/habits", owner, habitForm("Focus", {
        trackingKind: "duration",
        trackingFull: "30",
        trackingUnit: "minutes",
        trackingStep: "1",
      }));
      assert.equal(duration.status, 201, duration.payload.error);
      const durationId = duration.payload.habitId;
      assert.ok(durationId);

      const timerZone = ["UTC", "Asia/Manila", "America/New_York"].find(
        (zone) => dateKeyInTimeZone(new Date(), zone) === today,
      );
      assert.ok(timerZone);
      const timerDate = today;
      const started = await post(`/api/v1/habits/${durationId}/timer`, owner, {
        dateKey: timerDate,
        type: "start",
        operationId: "1:timer",
        timeZone: timerZone,
      });
      assert.equal(started.status, 200, started.payload.error);
      assert.equal(started.payload.activeTimer?.status, "running");
      assert.equal(started.payload.activeTimer?.timeZone, timerZone);

      const stopped = await post(`/api/v1/habits/${durationId}/timer`, owner, {
        dateKey: timerDate,
        type: "stop",
        operationId: "1:stop",
        timeZone: timerZone,
      });
      assert.equal(stopped.status, 200, stopped.payload.error);
      assert.equal(stopped.payload.activeTimer, null);
    } finally {
      try {
        await client.query("DELETE FROM users WHERE email = ANY($1::text[])", [[ownerEmail, otherEmail]]);
      } finally {
        client.release();
        await pool.end();
      }
    }
  });

  it("overlaps authenticated progress, completion, upgrade, and timer requests", async () => {
    const stamp = Date.now();
    const ownerEmail = `hq201-race-${stamp}@example.invalid`;
    const otherEmail = `hq201-race-other-${stamp}@example.invalid`;
    const now = new Date();
    const manilaToday = dateKeyInTimeZone(now, "Asia/Manila");
    const westToday = dateKeyInTimeZone(now, "Etc/GMT+12");
    const eastToday = dateKeyInTimeZone(now, "Pacific/Kiritimati");
    assert.ok(manilaToday && westToday && eastToday);
    const pool = createTestPool(2);
    const client = await pool.connect();
    async function openAccount(email: string) {
      const createdAt = new Date().toISOString();
      const userId = randomUUID();
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(`${token}:${authSecret()}`).digest("hex");
      await client.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'user', $6, $6)`,
        [userId, email, "not-a-login", "Race", generateUid(), createdAt],
      );
      await client.query(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), userId, tokenHash, new Date(Date.now() + 86400000).toISOString(), createdAt],
      );
      return { userId, cookie: `habitquest_session=${token}` };
    }
    async function economy(userId: string) {
      const result = await client.query(
        `SELECT
           (SELECT total_exp FROM user_progress WHERE user_id = $1) AS exp,
           (SELECT coalesce(sum(amount), 0)::int FROM exp_history WHERE user_id = $1) AS history,
           (SELECT total_coins FROM wallets WHERE user_id = $1) AS coins,
           (SELECT count(*)::int FROM habit_completions WHERE user_id = $1) AS completions`,
        [userId],
      );
      return result.rows[0] as { exp: number; history: number; coins: number; completions: number };
    }
    try {
      const owner = await openAccount(ownerEmail);
      const other = await openAccount(otherEmail);
      assert.equal((await post("/api/v1/saves", owner.cookie, { payload: createSeedData() })).status, 200);
      assert.equal((await post("/api/v1/saves", other.cookie, { payload: createSeedData() })).status, 200);

      const counter = await post("/api/v1/habits", owner.cookie, habitForm("Pushups", {
        trackingKind: "counter",
        trackingFull: "10",
        trackingMinimum: "3",
        trackingUnit: "reps",
        trackingStep: "1",
      }));
      assert.equal(counter.status, 201, counter.payload.error);
      const counterId = counter.payload.habitId!;
      const [left, right] = await Promise.all([
        post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
          dateKey: manilaToday,
          op: "increment",
          operationId: "1:tab-a",
          expectedRevision: 0,
          timeZone: "Asia/Manila",
        }),
        post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
          dateKey: manilaToday,
          op: "increment",
          operationId: "1:tab-b",
          expectedRevision: 0,
          timeZone: "Asia/Manila",
        }),
      ]);
      const outcomes = [left, right];
      assert.equal(outcomes.filter((result) => result.status === 200).length, 1);
      assert.equal(outcomes.filter((result) => result.status === 409).length, 1);
      const stored = await client.query(
        "SELECT amount, revision FROM habit_day_progress WHERE user_id = $1 AND habit_id = $2",
        [owner.userId, counterId],
      );
      assert.equal(stored.rows[0].amount, 1);
      assert.equal(stored.rows[0].revision, 1);
      const retried = await post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
        dateKey: manilaToday,
        op: "increment",
        operationId: "2:tab-b",
        expectedRevision: 1,
        timeZone: "Asia/Manila",
      });
      assert.equal(retried.status, 200, retried.payload.error);
      const afterRetry = await client.query(
        "SELECT amount FROM habit_day_progress WHERE user_id = $1 AND habit_id = $2",
        [owner.userId, counterId],
      );
      assert.equal(afterRetry.rows[0].amount, 2);

      const malformed = await post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
        dateKey: manilaToday,
        op: "increment",
        operationId: 12,
        timeZone: "Asia/Manila",
      });
      assert.equal(malformed.status, 400);
      const staleRevision = await post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
        dateKey: manilaToday,
        op: "set",
        amount: 9,
        operationId: "3:stale",
        expectedRevision: 0,
        timeZone: "Asia/Manila",
      });
      assert.equal(staleRevision.status, 409);
      const foreign = await post(`/api/v1/habits/${counterId}/progress`, other.cookie, {
        dateKey: manilaToday,
        op: "increment",
        operationId: "4:other",
        timeZone: "Asia/Manila",
      });
      assert.equal(foreign.payload.ok, false);

      if (westToday !== manilaToday) {
        const hopped = await post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
          dateKey: westToday,
          op: "increment",
          operationId: "5:west",
          timeZone: "Etc/GMT+12",
        });
        assert.equal(hopped.payload.ok, false);
        assert.match(hopped.payload.error ?? "", /today|settled/i);
      }
      if (eastToday !== manilaToday) {
        const hopped = await post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
          dateKey: eastToday,
          op: "increment",
          operationId: "5:east",
          timeZone: "Pacific/Kiritimati",
        });
        assert.equal(hopped.payload.ok, false);
        assert.match(hopped.payload.error ?? "", /today|settled/i);
      }
      const invalidZone = await post(`/api/v1/habits/${counterId}/progress`, owner.cookie, {
        dateKey: manilaToday,
        op: "increment",
        operationId: "6:bad-zone",
        timeZone: "Not/AZone",
      });
      assert.equal(invalidZone.payload.ok, false);

      const simple = await post("/api/v1/habits", owner.cookie, habitForm("Stretch", {}));
      assert.equal(simple.status, 201, simple.payload.error);
      const simpleId = simple.payload.habitId!;
      const beforeComplete = await economy(owner.userId);
      const completes = await Promise.all([
        post("/api/v1/habits/complete-batch", owner.cookie, {
          dateKey: manilaToday,
          habitIds: [simpleId],
          minimumHabitIds: [],
          timeZone: "Asia/Manila",
        }),
        post(`/api/v1/habits/${simpleId}/complete`, owner.cookie, {
          dateKey: manilaToday,
          minimum: false,
          timeZone: "Asia/Manila",
        }),
      ]);
      assert.equal(completes.filter((result) => result.status === 200).length >= 1, true);
      const afterComplete = await economy(owner.userId);
      assert.equal(afterComplete.completions, beforeComplete.completions + 1);
      assert.equal(
        afterComplete.history - beforeComplete.history,
        afterComplete.exp - beforeComplete.exp,
      );

      const measured = await post("/api/v1/habits", owner.cookie, habitForm("Pages", {
        trackingKind: "quantity",
        trackingFull: "2",
        trackingMinimum: "1",
        trackingUnit: "pages",
        trackingStep: "1",
      }));
      const measuredId = measured.payload.habitId!;
      const page = await post(`/api/v1/habits/${measuredId}/progress`, owner.cookie, {
        dateKey: manilaToday,
        op: "increment",
        operationId: "1:page",
        expectedRevision: 0,
        timeZone: "Asia/Manila",
      });
      assert.equal(page.status, 200, page.payload.error);
      const minimum = await post(`/api/v1/habits/${measuredId}/complete`, owner.cookie, {
        dateKey: manilaToday,
        minimum: true,
        timeZone: "Asia/Manila",
      });
      assert.equal(minimum.status, 200, minimum.payload.error);
      const fullPage = await post(`/api/v1/habits/${measuredId}/progress`, owner.cookie, {
        dateKey: manilaToday,
        op: "increment",
        operationId: "2:page",
        expectedRevision: 1,
        timeZone: "Asia/Manila",
      });
      assert.equal(fullPage.status, 200, fullPage.payload.error);
      const beforeUpgrade = await economy(owner.userId);
      const upgrades = await Promise.all([
        post(`/api/v1/habits/${measuredId}/upgrade`, owner.cookie, { dateKey: manilaToday, timeZone: "Asia/Manila" }),
        post(`/api/v1/habits/${measuredId}/upgrade`, owner.cookie, { dateKey: manilaToday, timeZone: "Asia/Manila" }),
      ]);
      assert.equal(
        upgrades.filter((result) => result.status === 200).length >= 1,
        true,
        upgrades.map((result) => `${result.status} ${result.payload.error ?? ""}`).join(" | "),
      );
      const afterUpgrade = await economy(owner.userId);
      const completion = await client.query(
        "SELECT count(*)::int AS n, bool_or(minimum) AS minimum, sum(exp_earned)::int AS exp FROM habit_completions WHERE user_id = $1 AND habit_id = $2",
        [owner.userId, measuredId],
      );
      assert.equal(completion.rows[0].n, 1);
      assert.equal(completion.rows[0].minimum, false);
      assert.equal(
        afterUpgrade.history - beforeUpgrade.history,
        afterUpgrade.exp - beforeUpgrade.exp,
      );
      assert.ok(afterUpgrade.exp >= beforeUpgrade.exp);
      assert.ok(afterUpgrade.coins >= beforeUpgrade.coins);

      const focusA = await post("/api/v1/habits", owner.cookie, habitForm("Focus A", {
        trackingKind: "duration",
        trackingFull: "30",
        trackingUnit: "minutes",
        trackingStep: "1",
      }));
      const focusB = await post("/api/v1/habits", owner.cookie, habitForm("Focus B", {
        trackingKind: "duration",
        trackingFull: "30",
        trackingUnit: "minutes",
        trackingStep: "1",
      }));
      const focusAId = focusA.payload.habitId!;
      const focusBId = focusB.payload.habitId!;
      const starts = await Promise.all([
        post(`/api/v1/habits/${focusAId}/timer`, owner.cookie, {
          dateKey: manilaToday,
          type: "start",
          operationId: "1:focus-a",
          timeZone: "Asia/Manila",
        }),
        post(`/api/v1/habits/${focusBId}/timer`, owner.cookie, {
          dateKey: manilaToday,
          type: "start",
          operationId: "1:focus-b",
          timeZone: "Asia/Manila",
        }),
      ]);
      assert.equal(starts.filter((result) => result.status === 200).length, 1);
      const timers = await client.query(
        "SELECT active_timer->>'habitId' AS habit_id FROM save_meta WHERE user_id = $1",
        [owner.userId],
      );
      assert.equal(Boolean(timers.rows[0].habit_id), true);
      const runningId = timers.rows[0].habit_id as string;
      const stolen = await post(`/api/v1/habits/${runningId}/timer`, other.cookie, {
        dateKey: manilaToday,
        type: "stop",
        operationId: "1:steal",
        timeZone: "Asia/Manila",
      });
      assert.equal(stolen.payload.ok, false);
      const stops = await Promise.all([
        post(`/api/v1/habits/${runningId}/timer`, owner.cookie, {
          dateKey: manilaToday,
          type: "stop",
          operationId: "2:stop-a",
          timeZone: "Asia/Manila",
        }),
        post(`/api/v1/habits/${runningId}/timer`, owner.cookie, {
          dateKey: manilaToday,
          type: "stop",
          operationId: "2:stop-b",
          timeZone: "Asia/Manila",
        }),
      ]);
      assert.equal(stops.filter((result) => result.status === 200).length, 1);
      const finalTimer = await client.query("SELECT active_timer FROM save_meta WHERE user_id = $1", [owner.userId]);
      assert.equal(finalTimer.rows[0].active_timer, null);
      const durationRows = await client.query(
        "SELECT count(*)::int AS n, coalesce(sum(amount), 0)::int AS amount FROM habit_day_progress WHERE user_id = $1 AND habit_id = $2",
        [owner.userId, runningId],
      );
      assert.equal(durationRows.rows[0].n, 1);
      assert.ok(durationRows.rows[0].amount >= 0);
    } finally {
      try {
        await client.query("DELETE FROM users WHERE email = ANY($1::text[])", [[ownerEmail, otherEmail]]);
      } finally {
        client.release();
        await pool.end();
      }
    }
  });

  it("finishes a counter target once, including the unlogged remainder", async () => {
    const stamp = Date.now();
    const email = `hq212-finish-${stamp}@example.invalid`;
    const today = getTodayDateKey();
    const pool = createTestPool(1);
    const client = await pool.connect();
    const now = new Date().toISOString();
    const userId = randomUUID();
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(`${token}:${authSecret()}`).digest("hex");
    await client.query(
      `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
       VALUES ($1, $2, 'not-a-login', 'Finish', $3, 'user', $4, $4)`,
      [userId, email, generateUid(), now],
    );
    await client.query(
      `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), userId, tokenHash, new Date(Date.now() + 86400000).toISOString(), now],
    );
    const cookie = `habitquest_session=${token}`;
    try {
      const saved = await post("/api/v1/saves", cookie, { payload: createSeedData() });
      assert.equal(saved.status, 200, saved.payload.error);
      const created = await post("/api/v1/habits", cookie, habitForm("Push-ups", {
        trackingKind: "counter",
        trackingFull: "50",
        trackingUnit: "reps",
        trackingStep: "10",
      }));
      assert.equal(created.status, 201, created.payload.error);
      const habitId = created.payload.habitId;
      assert.ok(habitId);
      const anonymous = await post(`/api/v1/habits/${habitId}/finish`, null, {
        dateKey: today,
        operationId: "1:anon",
      });
      assert.equal(anonymous.status, 401);
      const stepped = await post(`/api/v1/habits/${habitId}/progress`, cookie, {
        dateKey: today,
        op: "increment",
        operationId: "1:reps",
        expectedRevision: 0,
      });
      assert.equal(stepped.status, 200, stepped.payload.error);
      assert.equal(stepped.payload.dayProgress?.[0]?.amount, 10);
      const finished = await post(`/api/v1/habits/${habitId}/finish`, cookie, {
        dateKey: today,
        operationId: "2:finish",
        expectedRevision: 1,
      });
      assert.equal(finished.status, 200, finished.payload.error);
      assert.equal(finished.payload.dayProgress?.[0]?.amount, 50);
      assert.notEqual(finished.payload.completion?.minimum, true);
      const replay = await post(`/api/v1/habits/${habitId}/finish`, cookie, {
        dateKey: today,
        operationId: "2:finish",
        expectedRevision: 1,
      });
      assert.equal(replay.status, 200, replay.payload.error);
      const rows = await client.query(
        `SELECT
           (SELECT amount FROM habit_day_progress WHERE habit_id = $1) AS amount,
           (SELECT count(*)::int FROM habit_completions WHERE habit_id = $1) AS finishes`,
        [habitId],
      );
      assert.equal(Number(rows.rows[0].amount), 50);
      assert.equal(Number(rows.rows[0].finishes), 1);
    } finally {
      await client.query("DELETE FROM users WHERE id = $1", [userId]);
      client.release();
      await pool.end();
    }
  });

  it("rejects a stale finish, hides another owner's habit, and keeps one overlapping finish", async () => {
    const stamp = Date.now();
    const ownerEmail = `hq212-race-${stamp}@example.invalid`;
    const otherEmail = `hq212-race-other-${stamp}@example.invalid`;
    const today = getTodayDateKey();
    const pool = createTestPool(2);
    const client = await pool.connect();
    async function openAccount(email: string) {
      const now = new Date().toISOString();
      const userId = randomUUID();
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(`${token}:${authSecret()}`).digest("hex");
      await client.query(
        `INSERT INTO users (id, email, password_hash, display_name, uid, role, created_at, updated_at)
         VALUES ($1, $2, 'not-a-login', 'Race', $3, 'user', $4, $4)`,
        [userId, email, generateUid(), now],
      );
      await client.query(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), userId, tokenHash, new Date(Date.now() + 86400000).toISOString(), now],
      );
      return { userId, cookie: `habitquest_session=${token}` };
    }
    try {
      const owner = await openAccount(ownerEmail);
      const other = await openAccount(otherEmail);
      assert.equal((await post("/api/v1/saves", owner.cookie, { payload: createSeedData() })).status, 200);
      assert.equal((await post("/api/v1/saves", other.cookie, { payload: createSeedData() })).status, 200);
      const created = await post("/api/v1/habits", owner.cookie, habitForm("Pages", {
        trackingKind: "quantity",
        trackingFull: "2",
        trackingUnit: "pages",
        trackingStep: "0.5",
      }));
      assert.equal(created.status, 201, created.payload.error);
      const habitId = created.payload.habitId;
      assert.ok(habitId);

      const foreign = await post(`/api/v1/habits/${habitId}/finish`, other.cookie, {
        dateKey: today,
        operationId: "1:other",
      });
      assert.equal(foreign.payload.ok, false);
      assert.match(foreign.payload.error ?? "", /not found/i);

      const early = await post(`/api/v1/habits/${habitId}/progress`, owner.cookie, {
        dateKey: today,
        op: "set",
        amount: 500,
        operationId: "1:half",
        expectedRevision: 0,
      });
      assert.equal(early.status, 200, early.payload.error);
      assert.equal(early.payload.dayProgress?.[0]?.amount, 500);
      const incomplete = await client.query(
        "SELECT count(*)::int AS n FROM habit_completions WHERE habit_id = $1",
        [habitId],
      );
      assert.equal(incomplete.rows[0].n, 0);

      const stale = await post(`/api/v1/habits/${habitId}/finish`, owner.cookie, {
        dateKey: today,
        operationId: "2:stale",
        expectedRevision: 0,
      });
      assert.equal(stale.payload.ok, false);
      assert.match(stale.payload.error ?? "", /somewhere else/i);

      const wrongDay = await post(`/api/v1/habits/${habitId}/finish`, owner.cookie, {
        dateKey: "2020-01-01",
        operationId: "2:old",
        expectedRevision: 1,
      });
      assert.equal(wrongDay.payload.ok, false);

      const [left, right] = await Promise.all([
        post(`/api/v1/habits/${habitId}/finish`, owner.cookie, {
          dateKey: today,
          operationId: "2:left",
          expectedRevision: 1,
        }),
        post(`/api/v1/habits/${habitId}/finish`, owner.cookie, {
          dateKey: today,
          operationId: "2:right",
          expectedRevision: 1,
        }),
      ]);
      const outcomes = [left, right];
      assert.equal(outcomes.filter((entry) => entry.status === 200 && entry.payload.ok !== false).length >= 1, true);
      const rows = await client.query(
        `SELECT
           (SELECT amount FROM habit_day_progress WHERE habit_id = $1) AS amount,
           (SELECT count(*)::int FROM habit_completions WHERE habit_id = $1) AS finishes,
           (SELECT exp_earned FROM habit_completions WHERE habit_id = $1) AS exp`,
        [habitId],
      );
      assert.equal(Number(rows.rows[0].amount), 2000);
      assert.equal(Number(rows.rows[0].finishes), 1);
      assert.ok(Number(rows.rows[0].exp) === 10 || Number(rows.rows[0].exp) === 20);
    } finally {
      await client.query("DELETE FROM users WHERE email = ANY($1::text[])", [[ownerEmail, otherEmail]]);
      client.release();
      await pool.end();
    }
  });
});
