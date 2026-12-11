import { upgradeMeasuredFinish } from "~/lib/v1/tracking";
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
    return jsonError("Upgrade request must be JSON.", 400);
  }
  const dateKey = asNonEmptyString(body.data.dateKey);
  if (!dateKey) {
    return jsonError("dateKey must be YYYY-MM-DD.", 400);
  }
  const result = await upgradeMeasuredFinish(habitId, dateKey, readTimeZone(body.data.timeZone));
  if (result.status !== "ok") {
    return jsonFromUnauthenticatedOrError(result);
  }
  return jsonOk({
    updatedAt: result.updatedAt,
    dayProgress: result.dayProgress,
    activeTimer: result.activeTimer,
  });
}
