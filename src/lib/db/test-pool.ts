import { readFileSync } from "node:fs";
import pg from "pg";

export function loadTestEnv() {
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

export function testDatabaseUrl() {
  loadTestEnv();
  const url = process.env.DATABASE_URL?.trim();
  if (!url || url.startsWith("file:")) {
    return "postgresql://postgres@127.0.0.1:5432/habitquest";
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
    return host.includes("neon.tech") || host.includes("supabase") || host.includes("amazonaws.com");
  } catch {
    return connectionString.includes("sslmode=require");
  }
}

export function createTestPool(max = 4) {
  const connectionString = testDatabaseUrl();
  return new pg.Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 15_000,
    ssl: needsSsl(connectionString)
      ? { rejectUnauthorized: process.env.DATABASE_SSL_NO_VERIFY !== "true" }
      : undefined,
  });
}
