import { describe, expect, it } from "vitest";
import { createInitialState, logDoseG } from "../domain/creatine";
import { logProteinG } from "../domain/protein";
import {
  loadTrackerState,
  saveTrackerState,
  TRACKER_STORAGE_KEY,
  type StorageLike,
} from "./trackerStore";
import { applyTrackerChange, type TrackerSession } from "./trackerTransactions";
class MemoryStorage implements StorageLike {
  values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}
const now = new Date("2026-10-13T12:00:00Z");
const state = createInitialState(now, "Europe/Stockholm");
const session: TrackerSession = { state, blocked: false, status: "saved" };
describe("tracker transactions", () => {
  it("applies a stale tab's change to the newest snapshot and retains the other journal", () => {
    const storage = new MemoryStorage();
    const latest = logProteinG(
      logDoseG(state, 5, "2026-10-13"),
      30,
      "2026-10-13",
    );
    saveTrackerState(latest, storage);
    const next = applyTrackerChange(
      session,
      (current) => logDoseG(current, 2, "2026-10-13"),
      storage,
    );
    expect(next.state.doses[0].grams).toBe(7);
    expect(next.state.proteinDoses![0].grams).toBe(30);
    expect(loadTrackerState(storage, now, state.profile.timezone)).toEqual(
      next.state,
    );
    expect(session.state.doses).toEqual([]);
  });
  it("rejects a conflict using the latest total rather than an outdated tab value", () => {
    const storage = new MemoryStorage();
    saveTrackerState(logDoseG(state, 10, "2026-10-13"), storage);
    expect(() =>
      applyTrackerChange(
        session,
        (current) => {
          if (current.doses[0].grams !== 5) throw new Error("Entry changed");
          return current;
        },
        storage,
      ),
    ).toThrow("Entry changed");
    expect(
      loadTrackerState(storage, now, state.profile.timezone).doses[0].grams,
    ).toBe(10);
  });
  it.each([null, "{invalid", '{"version":99}'])(
    "never overwrites cleared or unreadable saved data",
    (raw) => {
      const storage = new MemoryStorage();
      if (raw !== null) storage.setItem(TRACKER_STORAGE_KEY, raw);
      const next = applyTrackerChange(
        session,
        (current) => logDoseG(current, 5, "2026-10-13"),
        storage,
      );
      expect(next.blocked).toBe(true);
      expect(next.status).toBe(
        raw === null ? "memory-only" : "recovery-needed",
      );
      expect(next.state.doses[0].grams).toBe(5);
      expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(raw);
    },
  );
  it("retains unsaved memory changes if persistence has failed", () => {
    const storage = new MemoryStorage();
    saveTrackerState(state, storage);
    const temporary = {
      ...session,
      status: "memory-only" as const,
      state: logDoseG(state, 3, "2026-10-13"),
    };
    const next = applyTrackerChange(
      temporary,
      (current) => logDoseG(current, 2, "2026-10-13"),
      storage,
    );
    expect(next.state.doses[0].grams).toBe(5);
    expect(next.status).toBe("saved");
  });
});
it("keeps a failed write in memory and rejects invalid changes before storage mutation", () => {
  const storage = new MemoryStorage();
  saveTrackerState(state, storage);
  const before = storage.getItem(TRACKER_STORAGE_KEY);
  expect(() =>
    applyTrackerChange(
      session,
      (current) => ({
        ...current,
        profile: { ...current.profile, dailyTargetG: 0 },
      }),
      storage,
    ),
  ).toThrow(/invalid/);
  expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(before);
  storage.setItem = () => {
    throw new Error("Quota exceeded");
  };
  const next = applyTrackerChange(
    session,
    (current) => logDoseG(current, 5, "2026-10-13"),
    storage,
  );
  expect(next.status).toBe("memory-only");
  expect(next.state.doses[0].grams).toBe(5);
  expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(before);
});
