/** Daily measured progress. Finish-target lives on the sibling finish route. */
import { recordMeasuredProgress } from "~/lib/v1/tracking";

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

const OPS = new Set(["increment", "decrement", "set", "reset"]);

export async function POST(
  request: Request,
  context: { params: Promise<{ habitId: string }> },
) {
  const { habitId } = await context.params;
  const body = await readJsonBody(request);
  if (!body.ok || !isRecord(body.data)) {
    return jsonError("Progress request must be JSON.", 400);
  }
  const dateKey = asNonEmptyString(body.data.dateKey);
  const operationId = asNonEmptyString(body.data.operationId);
  const op = asNonEmptyString(body.data.op);
  if (!dateKey || !operationId || !op || !OPS.has(op)) {
    return jsonError("Progress needs a date, an operation, and a type.", 400);
  }
  const amount = typeof body.data.amount === "number" ? body.data.amount : undefined;
  const expectedRevision = typeof body.data.expectedRevision === "number" ? body.data.expectedRevision : undefined;
  const confirm = body.data.confirm === "downgrade" || body.data.confirm === "remove" ? body.data.confirm : null;
  const result = await recordMeasuredProgress(habitId, dateKey, {
    op: op as "increment" | "decrement" | "set" | "reset",
    amount,
    operationId,
    expectedRevision,
    confirm,
  }, readTimeZone(body.data.timeZone));
  if (result.status === "error" && result.needsConfirm) {
    return Response.json({ ok: false, error: result.error, needsConfirm: result.needsConfirm }, { status: 409 });
  }
  if (result.status !== "ok") {
    return jsonFromUnauthenticatedOrError(result);
  }
  return jsonOk({
    updatedAt: result.updatedAt,
    dayProgress: result.dayProgress,
    activeTimer: result.activeTimer,
  });
}
