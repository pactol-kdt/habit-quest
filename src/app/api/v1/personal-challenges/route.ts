import type { PersonalChallengeDraft } from "@habitquest/shared";
import {
  createPersonalChallengeCommand,
  listPersonalChallengesCommand,
  personalChallengeStatus,
} from "~/lib/v1/personal-challenges";
import { isRecord, jsonError, jsonOk, readJsonBody } from "~/lib/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(result: { status: "unauthenticated" } | { status: "error"; error: string }) {
  if (result.status === "unauthenticated") {
    return jsonError("Sign in required.", 401);
  }
  return jsonError(result.error, personalChallengeStatus(result.error));
}

export async function GET(request: Request) {
  const zone = new URL(request.url).searchParams.get("timeZone");
  const result = await listPersonalChallengesCommand(zone);
  if (result.status !== "ok") {
    return fail(result);
  }
  return jsonOk({
    challenges: result.challenges,
    scores: result.scores,
    updatedAt: result.updatedAt,
  });
}

export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (!body.ok || !isRecord(body.data)) {
    return jsonError("Request body must be JSON.", 400);
  }
  const draft = body.data as unknown as PersonalChallengeDraft;
  const timeZone = typeof body.data.timeZone === "string" ? body.data.timeZone : null;
  const result = await createPersonalChallengeCommand(draft, timeZone);
  if (result.status !== "ok") {
    return fail(result);
  }
  return jsonOk(
    {
      challenges: result.challenges,
      scores: result.scores,
      updatedAt: result.updatedAt,
    },
    201,
  );
}
