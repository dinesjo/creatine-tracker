import { describe, expect, it } from "vitest";

import {
  CREATINE_MODEL,
  addDose,
  createInitialState,
  deriveCreatineEstimate,
  logDoseG,
  reconcileDoseDateAfterRollover,
  replaceDoseG,
  shiftDateKey,
  toDateKey,
  type DoseInput,
} from "./creatine";

const TIME_ZONE = "Europe/Stockholm";
const NOW = new Date("2026-07-15T10:00:00.000Z");

// Explicit historical fixture; production state begins without invented doses.
function seededState() {
  return logDoseG(createInitialState(NOW, TIME_ZONE), 25, "2026-07-14");
}

function atDate(dateKey: string): Date {
  return new Date(`${dateKey}T10:00:00.000Z`);
}

function routineStateEndingOn(endDateKey: string, days = 28) {
  const initial = seededState();

  return {
    ...initial,
    doses: Array.from({ length: days }, (_, index) => ({
      dateKey: shiftDateKey(endDateKey, index - days + 1),
      grams: 5,
    })),
  };
}

describe("date-only helpers", () => {
  it("derives local dates from an IANA time zone", () => {
    const nearMidnight = new Date("2026-07-15T22:30:00.000Z");

    expect(toDateKey(nearMidnight, "Europe/Stockholm")).toBe("2026-07-16");
    expect(toDateKey(nearMidnight, "America/New_York")).toBe("2026-07-15");
    expect(shiftDateKey("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("rejects invalid dates, time zones, and non-integer shifts", () => {
    expect(() => toDateKey(new Date(Number.NaN), TIME_ZONE)).toThrow(TypeError);
    expect(() => toDateKey(NOW, "Mars/Olympus_Mons")).toThrow(RangeError);
    expect(() => shiftDateKey("2026-02-30", 1)).toThrow(RangeError);
    expect(() => shiftDateKey("2026-07-15", 0.5)).toThrow(TypeError);
  });

  it("advances an untouched default log date at midnight without moving a chosen history date", () => {
    expect(
      reconcileDoseDateAfterRollover(
        "2026-07-15",
        "2026-07-15",
        "2026-07-16",
        false,
      ),
    ).toBe("2026-07-16");
    expect(
      reconcileDoseDateAfterRollover(
        "2026-07-14",
        "2026-07-15",
        "2026-07-16",
        true,
      ),
    ).toBe("2026-07-14");
    expect(
      reconcileDoseDateAfterRollover(
        "2026-07-17",
        "2026-07-15",
        "2026-07-16",
        true,
      ),
    ).toBe("2026-07-16");
  });
});

describe("creatine estimate", () => {
  it("corrects one daily total without adding to it or mutating the original history", () => {
    const state = seededState();
    const corrected = replaceDoseG(state, 5, "2026-07-14");
    expect(corrected.doses).toEqual([{ dateKey: "2026-07-14", grams: 5 }]);
    expect(state.doses[0].grams).toBe(25);
    expect(deriveCreatineEstimate(corrected, NOW).fillFraction).toBeCloseTo(
      1 / 28,
    );
    expect(() => replaceDoseG(state, 5, "2026-07-13")).toThrow(/no longer/);
    expect(() => replaceDoseG(state, Number.NaN, "2026-07-14")).toThrow();
  });
  it("does not leave a meaningless remainder after fractional doses complete a goal", () => {
    let state = createInitialState(NOW, TIME_ZONE);
    for (let i = 0; i < 50; i++) state = logDoseG(state, 0.1, "2026-07-15");
    expect(deriveCreatineEstimate(state, NOW).remainingTodayG).toBe(0);
  });
  it.each([3, 5])(
    "reaches the routine model ceiling after exactly 28 days at %i grams",
    (grams) => {
      const initial = createInitialState(NOW, TIME_ZONE);
      const dates = Array.from({ length: 28 }, (_, index) => ({
        dateKey: shiftDateKey("2026-07-15", index - 27),
        grams,
      }));
      expect(
        deriveCreatineEstimate({ ...initial, doses: dates.slice(0, -1) }, NOW)
          .fillFraction,
      ).toBeCloseTo(27 / 28);
      expect(
        deriveCreatineEstimate({ ...initial, doses: dates }, NOW).fillFraction,
      ).toBe(1);
    },
  );
  it("treats divided daily doses identically and ignores future entries in the estimate", () => {
    const initial = createInitialState(NOW, TIME_ZONE);
    const split = logDoseG(logDoseG(initial, 2, "2026-07-15"), 3, "2026-07-15");
    const single = logDoseG(initial, 5, "2026-07-15");
    expect(deriveCreatineEstimate(split, NOW)).toEqual(
      deriveCreatineEstimate(single, NOW),
    );
    expect(
      deriveCreatineEstimate(logDoseG(single, 20, "2026-07-16"), NOW),
    ).toEqual(deriveCreatineEstimate(single, NOW));
  });
  it("does not mistake fractional summation noise for a below-routine dose", () => {
    let state = createInitialState(NOW, TIME_ZONE);
    for (let i = 0; i < 10; i++) state = logDoseG(state, 0.3, "2026-07-15");
    expect(deriveCreatineEstimate(state, NOW).fillFraction).toBeCloseTo(1 / 28);
    expect(
      deriveCreatineEstimate(state, atDate("2026-07-16")).fillFraction,
    ).toBeCloseTo(1 / 28);
    let maintained = routineStateEndingOn("2026-07-14");
    for (let i = 0; i < 10; i++)
      maintained = logDoseG(maintained, 0.2, "2026-07-15");
    expect(
      deriveCreatineEstimate(maintained, atDate("2026-07-16")).fillFraction,
    ).toBe(1);
  });
  it("accepts an exactly full daily total despite addition noise and rejects a real excess", () => {
    let state = createInitialState(NOW, TIME_ZONE);
    for (let i = 0; i < 1000; i++) state = logDoseG(state, 0.1, "2026-07-15");
    expect(state.doses[0].grams).toBeCloseTo(100, 8);
    expect(() => logDoseG(state, 0.01, "2026-07-15")).toThrow();
  });
  it("rejects a new date at the storage limit without producing an invalid state", () => {
    const initial = createInitialState(NOW, TIME_ZONE);
    const state = {
      ...initial,
      doses: Array.from({ length: 5000 }, (_, index) => ({
        dateKey: shiftDateKey("2010-01-01", index),
        grams: 3,
      })),
    };
    expect(deriveCreatineEstimate(state, NOW).routineDaysRemaining).toBe(28);
    expect(state.doses).toHaveLength(5000);
    expect(() => logDoseG(state, 5, "2026-07-15")).toThrow(/5,000-day limit/);
    expect(logDoseG(state, 2, "2010-01-01").doses).toHaveLength(5000);
  });
  it("starts with an empty journal and a clearly assumed reference baseline", () => {
    const state = createInitialState(NOW, TIME_ZONE);

    expect(state.profile).toEqual({
      weightKg: 75,
      sex: "unspecified",
      dailyTargetG: 5,
      timezone: TIME_ZONE,
    });
    expect(state.doses).toEqual([]);
    expect(deriveCreatineEstimate(state, NOW).fillFraction).toBe(0);
  });

  it("maps the seeded loading day to a capped protocol fill estimate", () => {
    const state = seededState();
    const seedDay = new Date("2026-07-14T10:00:00.000Z");
    const estimate = deriveCreatineEstimate(state, seedDay);

    expect(estimate.todayDoseG).toBe(25);
    expect(estimate.loadingReferenceGPerDay).toBeCloseTo(22.5, 8);
    expect(estimate.loadingReferenceTotalG).toBeCloseTo(135, 8);
    expect(estimate.loadingReferencePlannedIntakeRemainingG).toBeCloseTo(
      112.5,
      8,
    );
    expect(estimate.fillFraction).toBeCloseTo(1 / 6, 8);
    expect(estimate.referenceScalePercent).toBeCloseTo(75 + 25 / 6, 8);
    expect(estimate.referenceConcentrationMmolPerKgDry).toBeCloseTo(
      120 + 40 / 6,
      8,
    );
  });

  it("only exposes a rough gram-scale muscle pool when skeletal muscle mass is supplied", () => {
    const initial = seededState();
    const state = {
      ...initial,
      profile: { ...initial.profile, skeletalMuscleMassKg: 30 },
    };
    const estimate = deriveCreatineEstimate(
      state,
      new Date("2026-07-14T10:00:00.000Z"),
    );

    expect(estimate.referenceMusclePoolBaselineG).toBeCloseTo(129, 8);
    expect(estimate.referenceMusclePoolCurrentG).toBeCloseTo(136.16666667, 6);
    expect(estimate.referenceMusclePoolUpperG).toBeCloseTo(172, 8);
    expect(estimate.referenceMusclePoolGapG).toBeCloseTo(35.83333333, 6);
  });

  it("does not use age or muscle mass as protocol-fill multipliers", () => {
    const initial = seededState();
    const reference = deriveCreatineEstimate(initial, NOW);
    const withDisplayAndSafetyContext = deriveCreatineEstimate(
      {
        ...initial,
        profile: {
          ...initial.profile,
          age: 30,
          skeletalMuscleMassKg: 30,
        },
      },
      NOW,
    );

    expect(withDisplayAndSafetyContext.fillFraction).toBe(
      reference.fillFraction,
    );
    expect(withDisplayAndSafetyContext.referenceScalePercent).toBe(
      reference.referenceScalePercent,
    );
    expect(withDisplayAndSafetyContext.referenceConcentrationMmolPerKgDry).toBe(
      reference.referenceConcentrationMmolPerKgDry,
    );
  });

  it("uses body weight for loading-style days but not 3–5 g routine days", () => {
    const initial = seededState();
    const routineAt75Kg = deriveCreatineEstimate(
      { ...initial, doses: [{ dateKey: "2026-07-15", grams: 5 }] },
      NOW,
    );
    const routineAt100Kg = deriveCreatineEstimate(
      {
        ...initial,
        profile: { ...initial.profile, weightKg: 100 },
        doses: [{ dateKey: "2026-07-15", grams: 5 }],
      },
      NOW,
    );
    const loadingAt75Kg = deriveCreatineEstimate(
      { ...initial, doses: [{ dateKey: "2026-07-15", grams: 25 }] },
      NOW,
    );
    const loadingAt100Kg = deriveCreatineEstimate(
      {
        ...initial,
        profile: { ...initial.profile, weightKg: 100 },
        doses: [{ dateKey: "2026-07-15", grams: 25 }],
      },
      NOW,
    );

    expect(routineAt100Kg.fillFraction).toBe(routineAt75Kg.fillFraction);
    expect(loadingAt100Kg.fillFraction).toBeLessThan(
      loadingAt75Kg.fillFraction,
    );
    expect(loadingAt100Kg.loadingReferenceGPerDay).toBe(30);
  });

  it("adds a 5 g routine day and derives today's remaining amount", () => {
    const initial = seededState();
    const state = logDoseG(initial, 5, "2026-07-15");
    const estimate = deriveCreatineEstimate(state, NOW);

    expect(estimate.todayDoseG).toBe(5);
    expect(estimate.remainingTodayG).toBe(0);
    expect(estimate.fillFraction).toBeCloseTo(1 / 6 + 1 / 28, 8);
    expect(estimate.routineDaysRemaining).toBe(23);
    expect(estimate.routinePlannedIntakeRemainingG).toBe(115);
    expect(estimate.projectedTargetDate).toBe("2026-08-07");
  });

  it("visibly advances the protocol estimate for a 3 g routine day", () => {
    const initial = seededState();
    const before = deriveCreatineEstimate(initial, NOW);
    const after = deriveCreatineEstimate(
      logDoseG(initial, 3, "2026-07-15"),
      NOW,
    );

    expect(after.todayDoseG).toBe(3);
    expect(after.remainingTodayG).toBe(2);
    expect(after.fillFraction).toBeGreaterThan(before.fillFraction);
    expect(after.referenceScalePercent).toBeGreaterThan(
      before.referenceScalePercent,
    );
    expect(after.routineDaysRemaining).toBe(23);
    expect(after.routinePlannedIntakeRemainingG).toBe(115);
  });

  it("reaches exact saturation, caps further gains, and reports no saturation intake remaining", () => {
    const saturated = routineStateEndingOn("2026-07-14");
    const openingNextDay = deriveCreatineEstimate(saturated, NOW);
    const withAnotherDose = deriveCreatineEstimate(
      logDoseG(saturated, 25, "2026-07-15"),
      NOW,
    );

    expect(openingNextDay.fillFraction).toBe(1);
    expect(openingNextDay.remainingTodayG).toBe(5);
    expect(openingNextDay.routineDaysRemaining).toBe(0);
    expect(openingNextDay.routinePlannedIntakeRemainingG).toBe(0);
    expect(openingNextDay.projectedTargetDate).toBe("2026-07-15");
    expect(withAnotherDose.fillFraction).toBe(1);
    expect(withAnotherDose.referenceScalePercent).toBe(100);
  });

  it.each([1, 2, 3, 7])(
    "declines only after %i fully completed blank day(s)",
    (completedBlankDays) => {
      const saturated = routineStateEndingOn("2026-07-08");
      const currentDateKey = shiftDateKey("2026-07-08", completedBlankDays + 1);
      const estimate = deriveCreatineEstimate(
        saturated,
        atDate(currentDateKey),
      );

      expect(estimate.fillFraction).toBeCloseTo(
        1 - completedBlankDays / CREATINE_MODEL.washoutDays,
        8,
      );
    },
  );

  it("does not decay merely because a new unlogged day has opened", () => {
    const saturated = routineStateEndingOn("2026-07-14");
    const lastDoseDay = deriveCreatineEstimate(saturated, atDate("2026-07-14"));
    const nextDay = deriveCreatineEstimate(saturated, atDate("2026-07-15"));

    expect(nextDay.todayDoseG).toBe(0);
    expect(nextDay.remainingTodayG).toBe(5);
    expect(nextDay.fillFraction).toBe(lastDoseDay.fillFraction);
  });

  it("treats 2 g/day as maintenance rather than immediate washout", () => {
    const saturated = routineStateEndingOn("2026-07-14");
    const maintained = deriveCreatineEstimate(
      logDoseG(saturated, 2, "2026-07-15"),
      NOW,
    );
    const followingDay = deriveCreatineEstimate(
      logDoseG(saturated, 2, "2026-07-15"),
      atDate("2026-07-16"),
    );

    expect(maintained.fillFraction).toBe(1);
    expect(followingDay.fillFraction).toBe(1);
    expect(maintained.routineDaysRemaining).toBe(0);
    expect(maintained.routinePlannedIntakeRemainingG).toBe(0);
  });

  it("defers loss from a sub-maintenance current-day log until that day is historical", () => {
    const saturated = routineStateEndingOn("2026-07-14");
    const withOneGram = logDoseG(saturated, 1, "2026-07-15");
    const currentDay = deriveCreatineEstimate(withOneGram, NOW);
    const followingDay = deriveCreatineEstimate(
      withOneGram,
      atDate("2026-07-16"),
    );

    expect(currentDay.fillFraction).toBe(1);
    expect(currentDay.remainingTodayG).toBe(4);
    expect(currentDay.routineDaysRemaining).toBe(0);
    expect(currentDay.routinePlannedIntakeRemainingG).toBe(0);
    expect(followingDay.fillFraction).toBeCloseTo(
      1 - 0.5 / CREATINE_MODEL.washoutDays,
      8,
    );
  });

  it("resumes gains immediately after completed missed days", () => {
    const saturated = routineStateEndingOn("2026-07-08");
    const beforeResume = deriveCreatineEstimate(
      saturated,
      atDate("2026-07-11"),
    );
    const resumed = deriveCreatineEstimate(
      logDoseG(saturated, 5, "2026-07-11"),
      atDate("2026-07-11"),
    );

    expect(beforeResume.fillFraction).toBeCloseTo(
      1 - 2 / CREATINE_MODEL.washoutDays,
      8,
    );
    expect(resumed.fillFraction).toBeCloseTo(
      1 - 2 / CREATINE_MODEL.washoutDays + 1 / CREATINE_MODEL.routineFillDays,
      8,
    );
    expect(resumed.fillFraction).toBeGreaterThan(beforeResume.fillFraction);
    expect(resumed.routineDaysRemaining).toBe(1);
    expect(resumed.routinePlannedIntakeRemainingG).toBe(5);
  });

  it("only accepts finite, positive gram inputs", () => {
    const state = seededState();
    const invalidUnit = {
      amount: 3,
      dateKey: "2026-07-15",
      unit: "mg",
    } as unknown as DoseInput;

    expect(() => addDose(state, invalidUnit)).toThrow(/unit "g"/);
    expect(() => logDoseG(state, 0, "2026-07-15")).toThrow(RangeError);
    expect(() => logDoseG(state, -1, "2026-07-15")).toThrow(RangeError);
    expect(() => logDoseG(state, Number.NaN, "2026-07-15")).toThrow(RangeError);
    expect(() => logDoseG(state, 5, "15 July 2026")).toThrow(RangeError);
  });
});
