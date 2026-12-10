import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isSameOriginMutation } from "~/lib/auth/same-origin";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function proxy(request: NextRequest) {
  if (!MUTATING.has(request.method)) {
    return NextResponse.next();
  }
  const path = request.nextUrl.pathname;
  if (!path.startsWith("/api/")) {
    return NextResponse.next();
  }
  if (path.startsWith("/api/cron/")) {
    return NextResponse.next();
  }
  if (!isSameOriginMutation(request)) {
    return NextResponse.json(
      { ok: false, error: "Cross-site request blocked." },
      { status: 403 },
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
