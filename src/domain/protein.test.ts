import { describe, expect, it } from "vitest";
import {
  cloneTrackerState,
  createInitialState,
  deriveCreatineEstimate,
  isValidTrackerState,
  logDoseG,
} from "./creatine";
import { logProteinG } from "./protein";
const now = new Date("2026-10-13T12:00:00Z");
const initial = createInitialState(now, "Europe/Stockholm");
describe("independent protein tracking", () => {
  it("aggregates known protein amounts per day without altering creatine estimates", () => {
    const creatine = logDoseG(initial, 5, "2026-10-13");
    const protein = logProteinG(
      logProteinG(creatine, 25.5, "2026-10-13"),
      30,
      "2026-10-13",
    );
    expect(protein.proteinDoses).toEqual([
      { dateKey: "2026-10-13", grams: 55.5 },
    ]);
    expect(deriveCreatineEstimate(protein, now)).toEqual(
      deriveCreatineEstimate(creatine, now),
    );
    expect(creatine.proteinDoses).toBeUndefined();
  });
  it("keeps protein data when adding creatine or cloning a backup", () => {
    const state = {
      ...logProteinG(initial, 30, "2026-10-13"),
      profile: {
        ...initial.profile,
        protein: { enabled: true, dailyTargetG: 120 },
      },
    };
    expect(logDoseG(state, 3, "2026-10-13").proteinDoses).toEqual(
      state.proteinDoses,
    );
    const clone = cloneTrackerState(state);
    clone.profile.protein!.dailyTargetG = 160;
    clone.proteinDoses![0].grams = 10;
    expect(state.profile.protein.dailyTargetG).toBe(120);
    expect(state.proteinDoses![0].grams).toBe(30);
  });
  it.each([0, -1, Number.NaN, Infinity, 501])(
    "rejects invalid protein quantities",
    (grams) =>
      expect(() => logProteinG(initial, grams, "2026-10-13")).toThrow(),
  );
  it("accepts a fractional sum at the daily cap without an invalid state", () => {
    let state = initial;
    for (let i = 0; i < 5000; i++)
      state = logProteinG(state, 0.1, "2026-10-13");
    expect(state.proteinDoses![0].grams).toBeCloseTo(500, 8);
    expect(isValidTrackerState(state)).toBe(true);
    expect(() => logProteinG(state, 0.01, "2026-10-13")).toThrow();
  });
  it("corrects a total and prevents over-limit or duplicate date data", () => {
    const state = logProteinG(initial, 400, "2026-10-13");
    expect(() => logProteinG(state, 101, "2026-10-13")).toThrow(
      /daily logging limit/,
    );
    expect(
      logProteinG(state, 25, "2026-10-13", true).proteinDoses![0].grams,
    ).toBe(25);
    expect(
      isValidTrackerState({
        ...state,
        proteinDoses: [...state.proteinDoses!, ...state.proteinDoses!],
      }),
    ).toBe(false);
  });
  it("uses the same creatine protocol equation regardless of preserved sex context", () => {
    const state = logDoseG(initial, 5, "2026-10-13");
    expect(
      deriveCreatineEstimate(
        { ...state, profile: { ...state.profile, sex: "female" } },
        now,
      ),
    ).toEqual(
      deriveCreatineEstimate(
        { ...state, profile: { ...state.profile, sex: "male" } },
        now,
      ),
    );
  });
});
