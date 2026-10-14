import { describe, expect, it } from "vitest";
import {
  createInitialState,
  deriveCreatineEstimate,
  logDoseG,
} from "./creatine";
import {
  editJournalTotal,
  journalTotal,
  restoreJournalChange,
} from "./journal";
import { logProteinG } from "./protein";
const original = logDoseG(
  logDoseG(
    createInitialState(new Date("2026-10-14T12:00:00Z")),
    3,
    "2026-10-12",
  ),
  5,
  "2026-10-14",
);
const edit = {
  kind: "creatine" as const,
  sourceDate: "2026-10-12",
  destinationDate: "2026-10-14",
  grams: 4,
  expectedSourceTotal: 3,
  expectedDestinationTotal: 5,
};
describe("journal date corrections", () => {
  it("combines a moved total with its destination and restores both with undo", () => {
    const result = editJournalTotal(original, edit);
    expect(journalTotal(result.state, "creatine", "2026-10-12")).toBe(0);
    expect(journalTotal(result.state, "creatine", "2026-10-14")).toBe(9);
    expect(restoreJournalChange(result.state, result.change)).toEqual(original);
    expect(original.doses).toHaveLength(2);
  });
  it("moves to an empty date without creating a duplicate record", () => {
    const result = editJournalTotal(original, {
      ...edit,
      destinationDate: "2026-10-13",
      grams: 3,
      expectedDestinationTotal: 0,
    });
    expect(result.state.doses).toHaveLength(2);
    expect(journalTotal(result.state, "creatine", "2026-10-13")).toBe(3);
    expect(restoreJournalChange(result.state, result.change)).toEqual(original);
  });
  it("replaces rather than adds when the date stays the same", () => {
    const result = editJournalTotal(original, {
      ...edit,
      destinationDate: edit.sourceDate,
      grams: 4,
    });
    expect(journalTotal(result.state, "creatine", edit.sourceDate)).toBe(4);
    expect(result.change.entries).toHaveLength(1);
    expect(restoreJournalChange(result.state, result.change)).toEqual(original);
  });
  it("moves fractional protein independently of the creatine calculation", () => {
    const state = logProteinG(
      logProteinG(original, 25.5, "2026-10-12"),
      30,
      "2026-10-14",
    );
    const result = editJournalTotal(state, {
      ...edit,
      kind: "protein",
      grams: 25.5,
      expectedSourceTotal: 25.5,
      expectedDestinationTotal: 30,
    });
    expect(journalTotal(result.state, "protein", "2026-10-14")).toBe(55.5);
    const now = new Date("2026-10-14T12:00:00Z");
    expect(deriveCreatineEstimate(result.state, now)).toEqual(
      deriveCreatineEstimate(state, now),
    );
    expect(restoreJournalChange(result.state, result.change)).toEqual(state);
  });
  it("rejects concurrent changes at either date before moving anything", () => {
    expect(() =>
      editJournalTotal(logDoseG(original, 1, edit.sourceDate), edit),
    ).toThrow(/entry changed/);
    expect(() =>
      editJournalTotal(logDoseG(original, 1, edit.destinationDate), edit),
    ).toThrow(/destination entry changed/);
  });
  it("keeps the source when combining would exceed a daily cap", () => {
    expect(() => editJournalTotal(original, { ...edit, grams: 100 })).toThrow(
      /cannot exceed/,
    );
    const state = logProteinG(
      logProteinG(original, 25, edit.sourceDate),
      499,
      edit.destinationDate,
    );
    expect(() =>
      editJournalTotal(state, {
        ...edit,
        kind: "protein",
        grams: 25,
        expectedSourceTotal: 25,
        expectedDestinationTotal: 499,
      }),
    ).toThrow(/500 g/);
    expect(journalTotal(state, "protein", edit.sourceDate)).toBe(25);
  });
  it("does not undo either date when one affected result has changed", () => {
    const result = editJournalTotal(original, edit);
    expect(
      restoreJournalChange(
        logDoseG(result.state, 1, edit.sourceDate),
        result.change,
      ),
    ).toBeNull();
    expect(
      restoreJournalChange(
        logDoseG(result.state, 1, edit.destinationDate),
        result.change,
      ),
    ).toBeNull();
    const independent = logDoseG(result.state, 2, "2026-10-10");
    expect(
      journalTotal(
        restoreJournalChange(independent, result.change)!,
        "creatine",
        "2026-10-10",
      ),
    ).toBe(2);
  });
  it("can correct a retained future date into the past", () => {
    const state = logDoseG(original, 5, "2026-10-15");
    const result = editJournalTotal(state, {
      ...edit,
      sourceDate: "2026-10-15",
      destinationDate: "2026-10-13",
      grams: 5,
      expectedSourceTotal: 5,
      expectedDestinationTotal: 0,
    });
    expect(journalTotal(result.state, "creatine", "2026-10-15")).toBe(0);
    expect(journalTotal(result.state, "creatine", "2026-10-13")).toBe(5);
  });
  it("rejects malformed destinations and amounts without changing the source", () => {
    expect(() =>
      editJournalTotal(original, {
        ...edit,
        destinationDate: "2026-02-30",
        expectedDestinationTotal: 0,
      }),
    ).toThrow();
    expect(() => editJournalTotal(original, { ...edit, grams: -1 })).toThrow();
    expect(journalTotal(original, "creatine", edit.sourceDate)).toBe(3);
  });
});

it("moves a record at the full journal limit without consuming another day", () => {
  const start = Date.UTC(2000, 0, 1);
  const state = {
    ...createInitialState(),
    doses: Array.from({ length: 5000 }, (_, i) => ({
      dateKey: new Date(start + i * 86400000).toISOString().slice(0, 10),
      grams: 3,
    })),
  };
  const source = state.doses[4999];
  const result = editJournalTotal(state, {
    ...edit,
    sourceDate: source.dateKey,
    destinationDate: "2026-10-14",
    grams: 3,
    expectedSourceTotal: 3,
    expectedDestinationTotal: 0,
  });
  expect(result.state.doses).toHaveLength(5000);
  expect(restoreJournalChange(result.state, result.change)).toEqual(state);
});

it("refuses an undo that would overflow the journal after independent additions", () => {
  const start = Date.UTC(2000, 0, 1);
  const state = {
    ...createInitialState(),
    doses: Array.from({ length: 5000 }, (_, i) => ({
      dateKey: new Date(start + i * 86400000).toISOString().slice(0, 10),
      grams: 3,
    })),
  };
  const result = editJournalTotal(state, {
    ...edit,
    sourceDate: state.doses[0].dateKey,
    destinationDate: state.doses[1].dateKey,
    grams: 3,
    expectedSourceTotal: 3,
    expectedDestinationTotal: 3,
  });
  const full = logDoseG(result.state, 3, "2026-10-14");
  expect(() => restoreJournalChange(full, result.change)).toThrow(/capacity/);
  expect(full.doses).toHaveLength(5000);
});
