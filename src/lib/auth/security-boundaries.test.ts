import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cronRequestAuthorized } from "./cron-auth.ts";
import { isSameOriginMutation } from "./same-origin.ts";
import { nextFixedWindow } from "./shared-rate-limit.ts";
import { roleForNewAccount } from "./signup-role.ts";

describe("signup admin provisioning", () => {
  it("keeps the first production account as a user unless bootstrap or the admin email matches", () => {
    assert.equal(
      roleForNewAccount({
        existingAccounts: 0,
        email: "ada@example.com",
        nodeEnv: "production",
      }),
      "user",
    );
    assert.equal(
      roleForNewAccount({
        existingAccounts: 0,
        email: "ada@example.com",
        nodeEnv: "production",
        adminBootstrap: "true",
      }),
      "admin",
    );
    assert.equal(
      roleForNewAccount({
        existingAccounts: 4,
        email: "ada@example.com",
        adminEmail: "ada@example.com",
        nodeEnv: "production",
      }),
      "admin",
    );
    assert.equal(
      roleForNewAccount({
        existingAccounts: 0,
        email: "ada@example.com",
        nodeEnv: "development",
      }),
      "admin",
    );
  });
});

describe("cron authentication", () => {
  it("accepts only a matching bearer secret and ignores a missing production secret", () => {
    assert.equal(
      cronRequestAuthorized({
        authorization: "Bearer night-key",
        secret: "night-key",
        nodeEnv: "production",
      }),
      true,
    );
    assert.equal(
      cronRequestAuthorized({
        authorization: "Bearer other",
        secret: "night-key",
        nodeEnv: "production",
      }),
      false,
    );
    assert.equal(
      cronRequestAuthorized({
        authorization: null,
        secret: undefined,
        nodeEnv: "production",
      }),
      false,
    );
    assert.equal(
      cronRequestAuthorized({
        authorization: null,
        secret: undefined,
        nodeEnv: "development",
      }),
      true,
    );
  });
});

describe("same-origin mutations", () => {
  it("rejects a foreign origin and a cross-site fetch", () => {
    const same = new Request("http://127.0.0.1:3001/api/v1/habits", {
      method: "POST",
      headers: { origin: "http://127.0.0.1:3001" },
    });
    const foreign = new Request("http://127.0.0.1:3001/api/v1/habits", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    const crossSite = new Request("http://127.0.0.1:3001/api/v1/habits", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    });
    const curl = new Request("http://127.0.0.1:3001/api/v1/habits", { method: "POST" });
    const rewritten = new Request("http://localhost:3001/api/v1/auth/sign-up", {
      method: "POST",
      headers: { host: "127.0.0.1:3001", origin: "http://127.0.0.1:3001" },
    });
    assert.equal(isSameOriginMutation(same), true);
    assert.equal(isSameOriginMutation(foreign), false);
    assert.equal(isSameOriginMutation(crossSite), false);
    assert.equal(isSameOriginMutation(curl), true);
    assert.equal(isSameOriginMutation(rewritten), true);
  });
});

describe("shared fixed window", () => {
  it("blocks the request after the limit and opens a new window later", () => {
    let state = nextFixedWindow(null, 2, 1_000, 0);
    assert.equal(state.limited, false);
    state = nextFixedWindow(state, 2, 1_000, 10);
    assert.equal(state.limited, false);
    assert.equal(state.hits, 2);
    const blocked = nextFixedWindow(state, 2, 1_000, 20);
    assert.equal(blocked.limited, true);
    assert.equal(blocked.hits, 2);
    const opened = nextFixedWindow(blocked, 2, 1_000, 1_000);
    assert.equal(opened.limited, false);
    assert.equal(opened.hits, 1);
  });
});
