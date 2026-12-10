import { jsonOk } from "~/lib/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESOURCES = {
  me: "GET /api/v1/me",
  updateMe: "PATCH /api/v1/me",
  signUp: "POST /api/v1/auth/sign-up",
  signIn: "POST /api/v1/auth/sign-in",
  signOut: "POST /api/v1/auth/sign-out",
  changePassword: "POST /api/v1/auth/change-password",
  habits: "GET /api/v1/habits",
  createHabit: "POST /api/v1/habits",
  updateHabit: "PATCH /api/v1/habits/:habitId",
  deleteHabit: "DELETE /api/v1/habits/:habitId",
  habitLifecycle: "POST /api/v1/habits/:habitId/lifecycle",
  completeHabit: "POST /api/v1/habits/:habitId/complete",
  reflectHabit: "POST /api/v1/habits/:habitId/reflection",
  uncompleteHabit: "POST /api/v1/habits/uncomplete",
  purchase: "POST /api/v1/shop/purchases",
  equip: "POST /api/v1/shop/equip",
  unequip: "POST /api/v1/shop/unequip",
  settings: "PATCH /api/v1/settings",
  onboarding: "POST /api/v1/onboarding",
  claims: "POST /api/v1/claims/{challenges|quests|season|streak-freeze}",
  leaderboard: "GET /api/v1/leaderboard",
  friends: "GET /api/v1/friends · GET /api/v1/friends/inbox · GET /api/v1/friends/requests/count · POST /api/v1/friends/lookup · POST /api/v1/friends/requests · POST /api/v1/friends/requests/:id/accept · DELETE /api/v1/friends/requests/:id · GET /api/v1/friends/requests/alerts · POST /api/v1/friends/requests/alerts/seen · GET /api/v1/friends/finishes · POST /api/v1/friends/finishes/seen · GET /api/v1/friends/accepts · POST /api/v1/friends/accepts/seen · GET /api/v1/friends/streaks · POST /api/v1/friends/streaks/seen · POST /api/v1/friends/cheers/seen · POST /api/v1/friends/activity/seen · GET /api/v1/friends/:userId/profile · DELETE /api/v1/friends/:userId · POST /api/v1/friends/:userId/block · POST /api/v1/friends/:userId/unblock · POST /api/v1/friends/:userId/nudge · POST /api/v1/friends/:userId/cheer",
  boot: "POST /api/v1/session/boot",
  settle: "POST /api/v1/session/settle",
  saves: "GET|POST /api/v1/saves",
  sync: "POST /api/v1/saves/sync",
  push: "GET /api/v1/push/config · POST|DELETE /api/v1/push/subscriptions · POST /api/v1/push/test",
  admin: "GET|PATCH /api/v1/admin/...",
} as const;

export async function GET() {
  return jsonOk({
    version: "v1",
    auth: "Cookie session (habitquest_session). Send credentials: include.",
    resources: RESOURCES,
  });
}
