import "server-only";

import { withPgClient } from "~/lib/db";
import { clientRateKey } from "~/lib/auth/rate-limit";
import { consumeFixedWindow } from "~/lib/auth/shared-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

async function limited(key: string, limit: number, windowMs: number) {
  return withPgClient(async (client) => {
    const decision = await consumeFixedWindow(client, key, limit, windowMs);
    return decision.limited;
  });
}

export async function signInSharedRateLimited(request: Request, email: string) {
  const account = await limited(clientRateKey(request, "sign-in", email), 8, FIFTEEN_MINUTES);
  const ip = await limited(clientRateKey(request, "sign-in-ip"), 40, FIFTEEN_MINUTES);
  return account || ip;
}

export async function signUpSharedRateLimited(request: Request) {
  return limited(clientRateKey(request, "sign-up"), 5, ONE_HOUR);
}

export async function passwordResetRequestSharedRateLimited(request: Request, email: string) {
  const byEmail = await limited(clientRateKey(request, "reset-email", email), 3, ONE_HOUR);
  const byIp = await limited(clientRateKey(request, "reset-ip"), 5, ONE_HOUR);
  return byEmail || byIp;
}

export async function passwordResetSubmitSharedRateLimited(request: Request) {
  return limited(clientRateKey(request, "reset-submit"), 8, ONE_HOUR);
}
