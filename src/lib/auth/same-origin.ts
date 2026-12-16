/**
 * Cookie-session CSRF check.
 * A browser cross-site request sends Origin or Sec-Fetch-Site: cross-site.
 * Server jobs and curl often send neither; those are allowed.
 * Cron is excluded by the caller.
 */
function expectedOrigins(request: Request) {
  const requestUrl = new URL(request.url);
  const origins = new Set([requestUrl.origin]);
  const host = request.headers.get("host")?.trim();
  if (host) {
    origins.add(`${requestUrl.protocol}//${host}`);
  }
  return origins;
}

export function isSameOriginMutation(request: Request) {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (expectedOrigins(request).has(originUrl.origin)) {
        return true;
      }
      const allowed = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
      if (allowed) {
        const allowedUrl = new URL(allowed);
        if (originUrl.origin === allowedUrl.origin) {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    return false;
  }
  return true;
}
