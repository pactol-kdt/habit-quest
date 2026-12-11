import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextMeasuredSyncStep } from "./measured-sync.ts";

describe("measured sync retries", () => {
  it("retries one dropped response and then keeps the local change", () => {
    const dropped = { status: "error" as const, retryable: true };
    assert.equal(nextMeasuredSyncStep(dropped, false), "retry");
    assert.equal(nextMeasuredSyncStep(dropped, true), "keep");
    assert.equal(nextMeasuredSyncStep({ status: "ok" }, true), "keep");
  });

  it("rolls back a definite rejection without retrying it", () => {
    assert.equal(nextMeasuredSyncStep({ status: "error", retryable: false }, false), "rollback");
    assert.equal(nextMeasuredSyncStep({ status: "unauthenticated" }, false), "rollback");
  });
});
