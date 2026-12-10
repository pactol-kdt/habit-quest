/**
 * Cookie-session CSRF check.
 * A browser cross-site request sends Origin or Sec-Fetch-Site: cross-site.
 * Server jobs and curl often send neither; those are allowed.
 * Cron is excluded by the caller.
 */
export function isSameOriginMutation(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.origin === requestUrl.origin) {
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
