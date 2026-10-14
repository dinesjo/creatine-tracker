import { describe, expect, it } from "vitest";
import { createInitialState, logDoseG } from "../domain/creatine";
import {
  createBackup,
  parseBackup,
  mergeBackup,
  exportDoseCsv,
} from "./backup";
const initial = createInitialState(
  new Date("2026-10-13T12:00:00Z"),
  "Europe/Stockholm",
);
describe("portable local backups", () => {
  it("round-trips a profile and fractional dated history without sharing object references", () => {
    const state = logDoseG(initial, 3.25, "2026-10-12");
    const restored = parseBackup(createBackup(state));
    expect(restored).toEqual(state);
    restored.doses[0].grams = 10;
    expect(state.doses[0].grams).toBe(3.25);
  });
  it("merges missing dates and keeps existing daily totals and preferences on conflicts", () => {
    const current = logDoseG(initial, 5, "2026-10-12");
    const incoming = logDoseG(
      logDoseG(
        { ...initial, profile: { ...initial.profile, weightKg: 100 } },
        25,
        "2026-10-12",
      ),
      3,
      "2026-10-11",
    );
    const merged = mergeBackup(current, incoming);
    expect(merged.doses).toEqual([
      { dateKey: "2026-10-11", grams: 3 },
      { dateKey: "2026-10-12", grams: 5 },
    ]);
    expect(merged.profile.weightKg).toBe(75);
    expect(mergeBackup(merged, incoming)).toEqual(merged);
  });
  it.each([
    "{broken",
    "null",
    '{"version":99,"format":"creatine-core-backup"}',
    JSON.stringify({
      format: "creatine-core-backup",
      version: 1,
      state: { ...initial, doses: [{ dateKey: "2026-02-30", grams: 5 }] },
    }),
  ])("rejects unreadable or invalid backups before modifying data", (text) =>
    expect(() => parseBackup(text)).toThrow(),
  );
  it("exports exact grams in chronological CSV with a stable header", () => {
    const state = logDoseG(
      logDoseG(initial, 5, "2026-10-13"),
      0.25,
      "2026-10-12",
    );
    expect(exportDoseCsv(state)).toBe(
      "date,creatine_grams\r\n2026-10-12,0.25\r\n2026-10-13,5\r\n",
    );
  });
});

describe("nutrition backup compatibility", () => {
  it("imports a version-one creatine backup without inventing protein history", () => {
    const restored = parseBackup(
      JSON.stringify({
        format: "creatine-core-backup",
        version: 1,
        state: initial,
      }),
    );
    expect(restored).toEqual(initial);
    expect(restored.proteinDoses).toBeUndefined();
  });
  it("retains protein history and preferences, and keeps overlapping protein totals during merge", () => {
    const current = {
      ...initial,
      profile: {
        ...initial.profile,
        protein: { enabled: true, dailyTargetG: 120 },
      },
      proteinDoses: [{ dateKey: "2026-10-13", grams: 50 }],
    };
    const incoming = {
      ...initial,
      proteinDoses: [
        { dateKey: "2026-10-13", grams: 70 },
        { dateKey: "2026-10-12", grams: 100 },
      ],
    };
    expect(parseBackup(createBackup(current))).toEqual(current);
    expect(mergeBackup(current, incoming).proteinDoses).toEqual([
      { dateKey: "2026-10-12", grams: 100 },
      { dateKey: "2026-10-13", grams: 50 },
    ]);
    expect(exportDoseCsv(current)).toBe(
      "date,creatine_grams,protein_grams\r\n2026-10-13,,50\r\n",
    );
  });
});

it("exports the journal schema without unrelated transient properties", () => {
  const state = {
    ...initial,
    transient: "temporary debug context",
    profile: { ...initial.profile, otherContext: "not part of the profile" },
  };
  const exported = JSON.parse(createBackup(state));
  expect(exported.state).toEqual(initial);
  expect(state.transient).toBe("temporary debug context");
});
