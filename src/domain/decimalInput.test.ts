import { expect, it } from "vitest";
import { decimalInput } from "./decimalInput";

it.each(["3.5", "3,5", " 3,50 "])("reads %s from a decimal keyboard", (raw) => {
  expect(decimalInput(raw)).toBe(3.5);
});
it.each(["", "3,", "3.", "0x20", "3,5,0", "3.5,0", "1e2", "5 g"])(
  "keeps %s invalid",
  (raw) => {
    expect(decimalInput(raw)).toBeNaN();
  },
);
