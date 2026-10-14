import { describe, expect, it } from "vitest";
import {
  calendarRows,
  isMonthKey,
  shiftMonthKey,
  validateMonthChoice,
} from "./calendar";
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

describe("calendar month selection", () => {
  it("accepts this month and earlier calendar years", () => {
    expect(validateMonthChoice("2026", "10", "2026-10")).toEqual({
      ok: true,
      month: "2026-10",
    });
    expect(validateMonthChoice("2024", "02", "2026-10")).toEqual({
      ok: true,
      month: "2024-02",
    });
    expect(validateMonthChoice("0000", "01", "2026-10")).toEqual({
      ok: true,
      month: "0000-01",
    });
  });
  it.each(["", "26", "2026.5", "1e3", "-001", "2027"])(
    "rejects ambiguous or future year %s",
    (year) => {
      expect(validateMonthChoice(year, "01", "2026-10")).toMatchObject({
        ok: false,
        field: "year",
      });
    },
  );
  it("rejects future and malformed months at the correct field", () => {
    expect(validateMonthChoice("2026", "11", "2026-10")).toMatchObject({
      ok: false,
      field: "month",
    });
    for (const month of ["00", "13", "2"])
      expect(validateMonthChoice("2025", month, "2026-10")).toMatchObject({
        ok: false,
        field: "month",
      });
  });
});
