import { expect, test } from "vitest";
import { updateWindow } from "./updatePolicy";
test("automatic reloads have a short opening window", () => {
  expect(updateWindow(500, 500, false)).toBe(true);
  expect(updateWindow(500, 10500, false)).toBe(false);
  expect(updateWindow(500, 499, false)).toBe(false);
});
test("activity cancels even a fast update", () => {
  expect(updateWindow(500, 501, true)).toBe(false);
});
