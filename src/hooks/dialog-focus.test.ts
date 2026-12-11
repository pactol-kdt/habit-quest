import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextDialogFocusIndex } from "./dialog-focus.ts";

describe("dialog focus order", () => {
  it("moves through the dialog and wraps at both ends", () => {
    assert.equal(nextDialogFocusIndex(4, 0, false), 1);
    assert.equal(nextDialogFocusIndex(4, 2, false), 3);
    assert.equal(nextDialogFocusIndex(4, 3, false), 0);
    assert.equal(nextDialogFocusIndex(4, 0, true), 3);
    assert.equal(nextDialogFocusIndex(4, 2, true), 1);
    assert.equal(nextDialogFocusIndex(4, -1, false), 0);
    assert.equal(nextDialogFocusIndex(4, -1, true), 3);
  });
});
