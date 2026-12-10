import { timingSafeEqual } from "node:crypto";

/**
 * Cron auth is the Authorization bearer only.
 * A query-string secret is ignored so it cannot land in access logs.
 * Production without a secret stays closed. Other environments stay open for local smoke tests.
 */
export function cronRequestAuthorized(input: {
  authorization: string | null;
  secret: string | undefined;
  nodeEnv: string | undefined;
}) {
  const secret = input.secret?.trim();
  if (!secret) {
    return input.nodeEnv !== "production";
  }
  const header = input.authorization ?? "";
  const expected = `Bearer ${secret}`;
  const left = Buffer.from(header);
  const right = Buffer.from(expected);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
