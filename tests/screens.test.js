// The buttons' short wait, and what a screen reader hears.
import test from "node:test";
import assert from "node:assert/strict";
import { LOCK_SEC, locked, spoken } from "../js/screens.js";

test("a screen that appears by itself ignores taps meant for the last one", () => {
  for (const screen of ["show", "miss", "end"]) {
    assert.ok(locked(screen, 0));
    assert.ok(locked(screen, LOCK_SEC - 0.01));
    assert.ok(!locked(screen, LOCK_SEC));
  }
});

test("the title and the lot never wait", () => {
  assert.ok(!locked("title", 0));
  assert.ok(!locked("lot", 0));
});

test("the result is said aloud", () => {
  assert.match(spoken("miss", { shortBy: 7 }), /^\$7 short/);
  assert.match(spoken("show"), /made doors/);
  assert.match(spoken("lot"), /touch screen or a mouse/);
});
