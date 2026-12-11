import { commandDurationTimer } from "~/lib/v1/tracking";
import {
  asNonEmptyString,
  isRecord,
  jsonError,
  jsonFromUnauthenticatedOrError,
  jsonOk,
  readJsonBody,
} from "~/lib/v1/http";
import { readTimeZone, type TimerCommand } from "@habitquest/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = new Set(["start", "pause", "resume", "stop", "cancel"]);

export async function POST(
  request: Request,
  context: { params: Promise<{ habitId: string }> },
) {
  const { habitId } = await context.params;
  const body = await readJsonBody(request);
  if (!body.ok || !isRecord(body.data)) {
    return jsonError("Timer request must be JSON.", 400);
  }
  const dateKey = asNonEmptyString(body.data.dateKey);
  const type = asNonEmptyString(body.data.type);
  const operationId = asNonEmptyString(body.data.operationId);
  if (!dateKey || !type || !TYPES.has(type) || !operationId) {
    return jsonError("Timer needs a date and an action.", 400);
  }
  const now = new Date().toISOString();
  const timeZone = readTimeZone(body.data.timeZone);
  const replace = body.data.replace === "save" || body.data.replace === "cancel" ? body.data.replace : undefined;
  const command = {
    type,
    habitId,
    now,
    operationId,
    ...(type === "start" && timeZone ? { timeZone } : {}),
    ...(replace ? { replace } : {}),
  } as TimerCommand;
  const result = await commandDurationTimer(command, dateKey, timeZone);
  if (result.status !== "ok") {
    return jsonFromUnauthenticatedOrError(result);
  }
  return jsonOk({
    updatedAt: result.updatedAt,
    dayProgress: result.dayProgress,
    activeTimer: result.activeTimer,
  });
}
