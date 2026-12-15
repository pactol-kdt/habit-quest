import { cancelPersonalChallengeCommand, personalChallengeStatus } from "~/lib/v1/personal-challenges";
import { isRecord, jsonError, jsonOk, readJsonBody } from "~/lib/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ challengeId: string }> },
) {
  const { challengeId } = await context.params;
  const body = await readJsonBody(request);
  const record = body.ok && isRecord(body.data) ? body.data : {};
  const timeZone = typeof record.timeZone === "string" ? record.timeZone : null;
  const expectedRevision = typeof record.expectedRevision === "number" ? record.expectedRevision : undefined;
  const result = await cancelPersonalChallengeCommand(challengeId, timeZone, expectedRevision);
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
