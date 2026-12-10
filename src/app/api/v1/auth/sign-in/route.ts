import { signInSharedRateLimited } from "~/lib/auth/rate-limit-db";
import { signIn } from "~/lib/v1/identity";
import {
  asNonEmptyString,
  isRecord,
  jsonError,
  jsonOk,
  readJsonBody,
  statusForCommandError,
} from "~/lib/v1/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonError(body.error, 400);
  }
  if (!isRecord(body.data)) {
    return jsonError("email and password are required.", 400);
  }

  const email = asNonEmptyString(body.data.email);
  const password = typeof body.data.password === "string" ? body.data.password : "";
  if (!email) {
    return jsonError("email and password are required.", 400);
  }
  if (await signInSharedRateLimited(request, email)) {
    return jsonError("Too many attempts. Try again later.", 429);
  }

  const result = await signIn(email, password);
  if (!result.ok) {
    return jsonError(result.error, statusForCommandError(result.error));
  }
  return jsonOk({ user: result.user });
}
