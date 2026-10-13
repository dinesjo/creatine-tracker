import { describe, expect, it } from "vitest";
import { calendarRows, isMonthKey, shiftMonthKey } from "./calendar";
describe("journal calendar", () => {
  it("covers each date exactly once in Monday-first rows", () => {
    const february = calendarRows("2024-02");
    expect(february[0]).toEqual([
      null,
      null,
      null,
      "2024-02-01",
      "2024-02-02",
      "2024-02-03",
      "2024-02-04",
    ]);
    expect(february.flat().filter(Boolean)).toHaveLength(29);
    expect(calendarRows("2026-02").flat().filter(Boolean)).toHaveLength(28);
    expect(calendarRows("2026-03").flat().filter(Boolean)).toHaveLength(31);
    expect(calendarRows("2026-06")[0][0]).toBe("2026-06-01");
  });
  it("crosses year boundaries and rejects malformed or unsupported dates", () => {
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(isMonthKey("2026-13")).toBe(false);
    expect(isMonthKey("2026-2")).toBe(false);
    expect(() => calendarRows("2026-00")).toThrow();
    expect(() => shiftMonthKey("9999-12", 1)).toThrow();
    expect(calendarRows("9999-12").flat().filter(Boolean)).toHaveLength(31);
  });
});
