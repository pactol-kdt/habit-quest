import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  hitRateLimit,
  passwordResetRequestRateLimited,
  resetRateLimits,
  signInRateLimited,
} from "./rate-limit.ts";

function requestFrom(ip: string) {
  return new Request("http://localhost/api/v1/auth/sign-in", {
    headers: { "x-forwarded-for": ip },
  });
}

describe("auth rate limit", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("blocks the 9th sign-in for the same account inside the window", () => {
    const request = requestFrom("203.0.113.10");
    for (let attempt = 0; attempt < 8; attempt += 1) {
      assert.equal(signInRateLimited(request, "ada@example.com", 1_000), false);
    }
    assert.equal(signInRateLimited(request, "ada@example.com", 1_000), true);
  });

  it("lets a different account continue after one account is limited", () => {
    const request = requestFrom("203.0.113.11");
    for (let attempt = 0; attempt < 8; attempt += 1) {
      signInRateLimited(request, "ada@example.com", 2_000);
    }
    assert.equal(signInRateLimited(request, "grace@example.com", 2_000), false);
  });

  it("limits password reset requests per email", () => {
    const request = requestFrom("203.0.113.12");
    assert.equal(passwordResetRequestRateLimited(request, "ada@example.com", 3_000), false);
    assert.equal(passwordResetRequestRateLimited(request, "ada@example.com", 3_000), false);
    assert.equal(passwordResetRequestRateLimited(request, "ada@example.com", 3_000), false);
    assert.equal(passwordResetRequestRateLimited(request, "ada@example.com", 3_000), true);
  });

  it("opens the window again after it expires", () => {
    assert.equal(hitRateLimit("bucket", 1, 1_000, 0).limited, false);
    assert.equal(hitRateLimit("bucket", 1, 1_000, 500).limited, true);
    assert.equal(hitRateLimit("bucket", 1, 1_000, 1_500).limited, false);
  });
});
