import { finishMeasuredTarget } from "~/lib/v1/tracking";
import { readTimeZone } from "@habitquest/shared";
import {
  asNonEmptyString,
  isRecord,
  jsonError,
  jsonFromUnauthenticatedOrError,
  jsonOk,
  readJsonBody,
} from "~/lib/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ habitId: string }> },
) {
  const { habitId } = await context.params;
  const body = await readJsonBody(request);
  if (!body.ok || !isRecord(body.data)) {
    return jsonError("Finish request must be JSON.", 400);
  }
  const dateKey = asNonEmptyString(body.data.dateKey);
  const operationId = asNonEmptyString(body.data.operationId);
  if (!dateKey || !operationId) {
    return jsonError("Finish needs a date and an operation.", 400);
  }
  const expectedRevision = typeof body.data.expectedRevision === "number" ? body.data.expectedRevision : undefined;
  const result = await finishMeasuredTarget(
    habitId,
    dateKey,
    { operationId, expectedRevision },
    readTimeZone(body.data.timeZone),
  );
  if (result.status !== "ok") {
    return jsonFromUnauthenticatedOrError(result);
  }
  return jsonOk(result);
}
