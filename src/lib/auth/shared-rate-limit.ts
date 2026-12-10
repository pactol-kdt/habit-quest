import type { PoolClient } from "pg";

export const AUTH_RATE_BUCKETS_SQL = `CREATE TABLE IF NOT EXISTS auth_rate_buckets (
  bucket_key VARCHAR(240) PRIMARY KEY,
  window_started_at BIGINT NOT NULL,
  hits INTEGER NOT NULL
)`;

export interface FixedWindowState {
  windowStartedAt: number;
  hits: number;
}

export interface FixedWindowDecision extends FixedWindowState {
  limited: boolean;
  retryAfterMs: number;
}

/**
 * Fixed window shared by every app process.
 * A sliding in-memory window cannot cross instances or restarts.
 */
export function nextFixedWindow(
  existing: FixedWindowState | null,
  limit: number,
  windowMs: number,
  now: number,
): FixedWindowDecision {
  if (!existing || now - existing.windowStartedAt >= windowMs) {
    return { limited: false, windowStartedAt: now, hits: 1, retryAfterMs: 0 };
  }
  if (existing.hits >= limit) {
    return {
      limited: true,
      windowStartedAt: existing.windowStartedAt,
      hits: existing.hits,
      retryAfterMs: Math.max(0, windowMs - (now - existing.windowStartedAt)),
    };
  }
  return {
    limited: false,
    windowStartedAt: existing.windowStartedAt,
    hits: existing.hits + 1,
    retryAfterMs: 0,
  };
}

export async function consumeFixedWindow(
  client: PoolClient,
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [key]);
    const found = await client.query<{ window_started_at: string; hits: number }>(
      "SELECT window_started_at, hits FROM auth_rate_buckets WHERE bucket_key = $1 FOR UPDATE",
      [key],
    );
    const row = found.rows[0];
    const decision = nextFixedWindow(
      row ? { windowStartedAt: Number(row.window_started_at), hits: Number(row.hits) } : null,
      limit,
      windowMs,
      now,
    );
    if (row) {
      await client.query(
        "UPDATE auth_rate_buckets SET window_started_at = $2, hits = $3 WHERE bucket_key = $1",
        [key, decision.windowStartedAt, decision.hits],
      );
    } else {
      await client.query(
        "INSERT INTO auth_rate_buckets (bucket_key, window_started_at, hits) VALUES ($1, $2, $3)",
        [key, decision.windowStartedAt, decision.hits],
      );
    }
    await client.query("COMMIT");
    return decision;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
