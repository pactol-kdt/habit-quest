import type { PersonalChallengeDraft } from "@habitquest/shared";
import {
  editPersonalChallengeCommand,
  personalChallengeStatus,
} from "~/lib/v1/personal-challenges";
import { isRecord, jsonError, jsonOk, readJsonBody } from "~/lib/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ challengeId: string }> },
) {
  const { challengeId } = await context.params;
  const body = await readJsonBody(request);
  if (!body.ok || !isRecord(body.data)) {
    return jsonError("Request body must be JSON.", 400);
  }
  const timeZone = typeof body.data.timeZone === "string" ? body.data.timeZone : null;
  const result = await editPersonalChallengeCommand(
    challengeId,
    body.data as unknown as PersonalChallengeDraft,
    timeZone,
  );
  if (result.status === "unauthenticated") {
    return jsonError("Sign in required.", 401);
  }
  if (result.status === "error") {
    return jsonError(result.error, personalChallengeStatus(result.error));
  }
  return jsonOk({
    challenges: result.challenges,
    scores: result.scores,
    updatedAt: result.updatedAt,
  });
}
