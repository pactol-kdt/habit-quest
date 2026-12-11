import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import pg from "pg";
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

function databaseUrl() {
  loadLocalEnv();
  const url = process.env.DATABASE_URL?.trim();
  if (!url || url.startsWith("file:")) {
    return "postgresql://postgres@127.0.0.1:5432/habitquest";
  }
  return url;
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
  };
  return { status: response.status, payload };
}

describe("authenticated measured HTTP mutations", () => {
  it("records progress, rejects stale retries and other owners, and runs a timer", async () => {
    const stamp = Date.now();
    const ownerEmail = `hq201-owner-${stamp}@example.invalid`;
    const otherEmail = `hq201-other-${stamp}@example.invalid`;
    const today = getTodayDateKey();
    const pool = new pg.Pool({ connectionString: databaseUrl(), max: 1 });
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
      assert.match(past.payload.error ?? "", /today/i);

      const duration = await post("/api/v1/habits", owner, habitForm("Focus", {
        trackingKind: "duration",
        trackingFull: "30",
        trackingUnit: "minutes",
        trackingStep: "1",
      }));
      assert.equal(duration.status, 201, duration.payload.error);
      const durationId = duration.payload.habitId;
      assert.ok(durationId);

      const started = await post(`/api/v1/habits/${durationId}/timer`, owner, {
        dateKey: today,
        type: "start",
        operationId: "1:timer",
        timeZone: "America/New_York",
      });
      assert.equal(started.status, 200, started.payload.error);
      assert.equal(started.payload.activeTimer?.status, "running");
      assert.equal(started.payload.activeTimer?.timeZone, "America/New_York");

      const stopped = await post(`/api/v1/habits/${durationId}/timer`, owner, {
        dateKey: today,
        type: "stop",
        operationId: "1:stop",
        timeZone: "America/New_York",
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
});
