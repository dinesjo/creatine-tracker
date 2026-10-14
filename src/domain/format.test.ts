import { describe, expect, it } from "vitest";
import { formatQuantity, formatCalendarDay } from "./format";
describe("recorded quantities", () => {
  it("keeps a tiny positive log distinct from zero without false precision", () => {
    expect(formatQuantity(0)).toBe("0");
    expect(formatQuantity(0.00001)).toBe("<0.001");
    expect(formatQuantity(0.001)).toBe("0.001");
    expect(formatQuantity(25.5)).toBe("25.5");
    expect(formatQuantity(5.000000000000002)).toBe("5");
  });
});

it("labels validated calendar dates without a local time-zone shift", () => {
  expect(
    formatCalendarDay("2024-02-29", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  ).toBe("29 February 2024");
  expect(formatCalendarDay("2026-10-14", { weekday: "short" })).toBe("Wed");
  expect(() => formatCalendarDay("2026-02-30")).toThrow(/Invalid calendar/);
});
