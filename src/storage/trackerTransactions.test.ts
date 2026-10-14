import { describe, expect, it } from "vitest";
import { createInitialState, logDoseG } from "../domain/creatine";
import { logProteinG } from "../domain/protein";
import {
  loadTrackerState,
  saveTrackerState,
  TRACKER_STORAGE_KEY,
  type StorageLike,
} from "./trackerStore";
import {
  applyTrackerChange,
  recoverTrackerSession,
  reconcileStorageEvent,
  loadSavedSession,
  type TrackerSession,
} from "./trackerTransactions";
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
        raw === null
          ? "memory-only"
          : raw.includes("99")
            ? "version-mismatch"
            : "recovery-needed",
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
      knownSavedState: state,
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

describe("protected recovery and temporary data", () => {
  it("preserves an unreadable raw value before replacement and leaves it intact if the write fails", () => {
    const storage = new MemoryStorage();
    const raw = "{incomplete original value";
    storage.setItem(TRACKER_STORAGE_KEY, raw);
    const originals: string[] = [];
    storage.setItem = () => {
      throw new Error("Quota exceeded");
    };
    expect(() =>
      recoverTrackerSession(
        { ...session, blocked: true, status: "recovery-needed" },
        (value) => originals.push(value),
        storage,
      ),
    ).toThrow(/still preserved/);
    expect(originals).toEqual([raw]);
    expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(raw);
  });
  it("does not overwrite valid data that arrived before a recovery attempt", () => {
    const storage = new MemoryStorage();
    const latest = logDoseG(state, 5, "2026-10-13");
    saveTrackerState(latest, storage);
    expect(() => recoverTrackerSession(session, () => {}, storage)).toThrow(
      /already available/,
    );
    expect(loadTrackerState(storage, now, state.profile.timezone)).toEqual(
      latest,
    );
  });
  it("keeps temporary entries when another tab saves and prevents further silent overwrites", () => {
    const temporary = {
      ...session,
      state: logDoseG(state, 3, "2026-10-13"),
      status: "memory-only" as const,
      knownSavedState: state,
    };
    const latest = logProteinG(state, 30, "2026-10-13");
    const event = {
      status: "loaded" as const,
      source: "current" as const,
      state: latest,
    };
    const held = reconcileStorageEvent(temporary, event, true);
    expect(held.state).toEqual(temporary.state);
    expect(held.externalChanged).toBe(true);
    expect(held.blocked).toBe(true);
    const storage = new MemoryStorage();
    saveTrackerState(latest, storage);
    const changed = applyTrackerChange(
      temporary,
      (current) => logDoseG(current, 2, "2026-10-13"),
      storage,
    );
    expect(changed.state.doses[0].grams).toBe(5);
    expect(changed.externalChanged).toBe(true);
    expect(loadTrackerState(storage, now, state.profile.timezone)).toEqual(
      latest,
    );
    let backup;
    const loaded = loadSavedSession(
      held,
      (current) => {
        backup = current;
      },
      storage,
    );
    expect(backup).toEqual(temporary.state);
    expect(loaded.state).toEqual(latest);
    expect(loaded.status).toBe("saved");
  });
});

it("recovers an unreadable snapshot after preserving its exact raw content", () => {
  const storage = new MemoryStorage();
  const original = '{"version":2,"state":{"unknown":"preserve me"}}';
  storage.setItem(TRACKER_STORAGE_KEY, original);
  let preserved;
  const recovered = recoverTrackerSession(
    { ...session, status: "recovery-needed", blocked: true },
    (raw) => {
      preserved = raw;
    },
    storage,
  );
  expect(preserved).toBe(original);
  expect(recovered.status).toBe("saved");
  expect(loadTrackerState(storage, now, state.profile.timezone)).toEqual(state);
});
it("preserves the tracker and saved snapshot when a recovery copy cannot be made", () => {
  const storage = new MemoryStorage();
  storage.setItem(TRACKER_STORAGE_KEY, "{original");
  expect(() =>
    recoverTrackerSession(
      session,
      () => {
        throw new Error("Download blocked");
      },
      storage,
    ),
  ).toThrow("Download blocked");
  expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe("{original");
  storage.getItem = () => {
    throw new Error("Read blocked");
  };
  expect(() => recoverTrackerSession(session, () => {}, storage)).toThrow(
    /could not be read/,
  );
});

it("requires a compatible app version instead of resetting an unsupported snapshot", () => {
  const storage = new MemoryStorage();
  const original = '{"version":99,"state":{"futureData":"keep"}}';
  storage.setItem(TRACKER_STORAGE_KEY, original);
  const copies: string[] = [];
  expect(() =>
    recoverTrackerSession(session, (raw) => copies.push(raw), storage),
  ).toThrow(/another app version/);
  expect(copies).toEqual([]);
  expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(original);
});
