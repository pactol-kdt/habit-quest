type Bucket = number[];

const buckets = new Map<string, Bucket>();

export function resetRateLimits() {
  buckets.clear();
}

export function hitRateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  const recent = (buckets.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return {
      limited: true,
      retryAfterMs: Math.max(0, windowMs - (now - recent[0]!)),
    };
  }
  recent.push(now);
  buckets.set(key, recent);
  return { limited: false, retryAfterMs: 0 };
}

export function clientRateKey(request: Request, bucket: string, subject = "") {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const ip = forwarded || request.headers.get("x-real-ip")?.trim() || "local";
  return `${bucket}:${ip}:${subject.trim().toLowerCase()}`;
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

export function signInRateLimited(request: Request, email: string, now = Date.now()) {
  const byAccount = hitRateLimit(clientRateKey(request, "sign-in", email), 8, FIFTEEN_MINUTES, now);
  const byIp = hitRateLimit(clientRateKey(request, "sign-in-ip"), 40, FIFTEEN_MINUTES, now);
  return byAccount.limited || byIp.limited;
}

export function signUpRateLimited(request: Request, now = Date.now()) {
  return hitRateLimit(clientRateKey(request, "sign-up"), 5, ONE_HOUR, now).limited;
}

export function passwordResetRequestRateLimited(request: Request, email: string, now = Date.now()) {
  const byEmail = hitRateLimit(
    clientRateKey(request, "reset-email", email),
    3,
    ONE_HOUR,
    now,
  );
  const byIp = hitRateLimit(clientRateKey(request, "reset-ip"), 5, ONE_HOUR, now);
  return byEmail.limited || byIp.limited;
}

export function passwordResetSubmitRateLimited(request: Request, now = Date.now()) {
  return hitRateLimit(clientRateKey(request, "reset-submit"), 8, ONE_HOUR, now).limited;
}
