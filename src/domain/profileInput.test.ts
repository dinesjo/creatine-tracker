import { describe, expect, it } from "vitest";
import { createDefaultProfile } from "./creatine";
import { validateProfileInputs } from "./profileInput";
const profile = { ...createDefaultProfile("Europe/Stockholm"), age: 30 };
const input = {
  weight: "75",
  target: "5",
  muscle: "",
  timezone: "Europe/Stockholm",
};
describe("profile form validation", () => {
  it.each([
    ["weight", ""],
    ["weight", "Infinity"],
    ["target", "0"],
    ["target", "6"],
    ["muscle", "76"],
    ["muscle", "NaN"],
    ["timezone", "Mars/Olympus"],
  ])(
    "identifies invalid %s without changing stored context",
    (field, value) => {
      const result = validateProfileInputs(profile, {
        ...input,
        [field]: value,
      });
      expect(result).toMatchObject({ ok: false, field });
      expect(profile.age).toBe(30);
    },
  );
  it("preserves historical profile context while accepting optional blank muscle mass and fractional goals", () => {
    expect(
      validateProfileInputs(profile, {
        ...input,
        target: "3.5",
        weight: "80.2",
        timezone: " UTC ",
      }),
    ).toEqual({
      ok: true,
      profile: {
        ...profile,
        weightKg: 80.2,
        dailyTargetG: 3.5,
        skeletalMuscleMassKg: undefined,
        timezone: "UTC",
      },
    });
  });
});
