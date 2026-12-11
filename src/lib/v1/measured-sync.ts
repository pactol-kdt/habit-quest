export type MeasuredSyncState =
  | { status: "ok" }
  | { status: "unauthenticated" }
  | { status: "error"; retryable?: boolean };

/**
 * A dropped response is retried once with the same operation id.
 * If that retry also cannot be classified, the local change stays.
 * Rolling it back would forget a save the server may already have stored.
 * A definite rejection still restores the previous snapshot.
 */
export function nextMeasuredSyncStep(
  result: MeasuredSyncState,
  alreadyRetried: boolean,
): "keep" | "retry" | "rollback" {
  if (result.status === "ok") {
    return "keep";
  }
  if (result.status === "error" && result.retryable) {
    return alreadyRetried ? "keep" : "retry";
  }
  return "rollback";
}
