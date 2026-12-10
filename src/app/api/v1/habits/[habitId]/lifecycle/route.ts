import { setHabitLifecycle } from "~/lib/v1/habits";
import {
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
  if (!body.ok) {
    return jsonError(body.error, 400);
  }
  if (!isRecord(body.data)) {
    return jsonError("Invalid habit update.", 400);
  }

  const action = body.data.action;
  if (action !== "archive" && action !== "restore" && action !== "pause" && action !== "resume") {
    return jsonError("action must be archive, restore, pause, or resume.", 400);
  }
  const pauseUntil =
    typeof body.data.pauseUntil === "string" ? body.data.pauseUntil : null;

  const result = await setHabitLifecycle(habitId, action, pauseUntil);
  if (result.status !== "ok") {
    return jsonFromUnauthenticatedOrError(result);
  }
  return jsonOk({
    habitId: result.habitId,
    habit: result.habit,
    updatedAt: result.updatedAt,
  });
}
