import { describe, expect, it } from "vitest";
import { formatQuantity } from "./format";
describe("recorded quantities", () => {
  it("keeps a tiny positive log distinct from zero without false precision", () => {
    expect(formatQuantity(0)).toBe("0");
    expect(formatQuantity(0.00001)).toBe("<0.001");
    expect(formatQuantity(0.001)).toBe("0.001");
    expect(formatQuantity(25.5)).toBe("25.5");
    expect(formatQuantity(5.000000000000002)).toBe("5");
  });
});
