import { describe, expect, it } from "vitest";

import { createInitialState, logDoseG } from "../domain/creatine";
import {
  TRACKER_STORAGE_KEY,
  TRACKER_STORAGE_VERSION,
  loadTrackerState,
  loadTrackerStateResult,
  saveTrackerState,
  type StorageLike,
} from "./trackerStore";

const NOW = new Date("2026-07-15T10:00:00.000Z");
const TIME_ZONE = "Europe/Stockholm";

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe("tracker persistence", () => {
  it("starts with an empty journal when storage is empty", () => {
    const storage = new MemoryStorage();
    const result = loadTrackerStateResult(storage, NOW, TIME_ZONE);

    expect(result.status).toBe("initial");
    expect(result.state.doses).toEqual([]);
    expect(storage.getItem(TRACKER_STORAGE_KEY)).toBeNull();
  });

  it("round-trips a validated state in a versioned envelope", () => {
    const storage = new MemoryStorage();
    const initial = createInitialState(NOW, TIME_ZONE);
    const state = logDoseG(initial, 5, "2026-07-15");

    expect(saveTrackerState(state, storage)).toBe(true);
    expect(
      JSON.parse(storage.getItem(TRACKER_STORAGE_KEY) ?? "null"),
    ).toMatchObject({
      version: TRACKER_STORAGE_VERSION,
    });
    expect(loadTrackerStateResult(storage, NOW, TIME_ZONE)).toEqual({
      status: "loaded",
      source: "current",
      state,
    });
    expect(loadTrackerState(storage, NOW, TIME_ZONE)).toEqual(state);
  });

  it("migrates an unversioned gram-only legacy state", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      TRACKER_STORAGE_KEY,
      JSON.stringify({
        profile: {
          bodyWeightKg: 80,
          sex: "male",
          dailyDoseG: 5,
          timeZone: TIME_ZONE,
        },
        logs: [
          { date: "2026-07-14", amount: 3, unit: "g" },
          { date: "2026-07-14", amountG: 2 },
        ],
      }),
    );

    expect(loadTrackerStateResult(storage, NOW, TIME_ZONE)).toEqual({
      status: "loaded",
      source: "legacy",
      state: {
        profile: {
          weightKg: 80,
          sex: "male",
          dailyTargetG: 5,
          timezone: TIME_ZONE,
        },
        doses: [{ dateKey: "2026-07-14", grams: 5 }],
      },
    });
  });

  it("reports corrupt JSON without replacing the stored value", () => {
    const fallback = createInitialState(NOW, TIME_ZONE);
    const storage = new MemoryStorage();
    const raw = "{not-json";

    storage.setItem(TRACKER_STORAGE_KEY, raw);

    expect(loadTrackerStateResult(storage, NOW, TIME_ZONE)).toEqual({
      status: "corrupt",
      state: fallback,
    });
    expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(raw);
    expect(loadTrackerState(storage, NOW, TIME_ZONE)).toEqual(fallback);
  });

  it("reports unsupported versions without replacing the stored value", () => {
    const fallback = createInitialState(NOW, TIME_ZONE);
    const storage = new MemoryStorage();
    const raw = JSON.stringify({ version: 99, state: {} });

    storage.setItem(TRACKER_STORAGE_KEY, raw);

    expect(loadTrackerStateResult(storage, NOW, TIME_ZONE)).toEqual({
      status: "unsupported",
      storedVersion: 99,
      state: fallback,
    });
    expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(raw);
    expect(loadTrackerState(storage, NOW, TIME_ZONE)).toEqual(fallback);
  });

  it("reports an invalid current envelope without replacing the stored value", () => {
    const fallback = createInitialState(NOW, TIME_ZONE);
    const storage = new MemoryStorage();
    const raw = JSON.stringify({
      version: TRACKER_STORAGE_VERSION,
      state: {
        ...fallback,
        profile: { ...fallback.profile, dailyTargetG: 0 },
      },
    });

    storage.setItem(TRACKER_STORAGE_KEY, raw);

    expect(loadTrackerStateResult(storage, NOW, TIME_ZONE)).toEqual({
      status: "invalid",
      state: fallback,
    });
    expect(storage.getItem(TRACKER_STORAGE_KEY)).toBe(raw);
    expect(loadTrackerState(storage, NOW, TIME_ZONE)).toEqual(fallback);
  });

  it("rejects invalid legacy non-gram data", () => {
    const fallback = createInitialState(NOW, TIME_ZONE);
    const storage = new MemoryStorage();

    storage.setItem(
      TRACKER_STORAGE_KEY,
      JSON.stringify({
        profile: fallback.profile,
        entries: [{ date: "2026-07-14", amount: 25_000, unit: "mg" }],
      }),
    );
    expect(loadTrackerStateResult(storage, NOW, TIME_ZONE)).toEqual({
      status: "invalid",
      state: fallback,
    });
  });

  it("contains storage access failures and refuses invalid state", () => {
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    const fallback = createInitialState(NOW, TIME_ZONE);
    const invalidState = {
      ...fallback,
      profile: { ...fallback.profile, dailyTargetG: 0 },
    };

    expect(loadTrackerStateResult(throwingStorage, NOW, TIME_ZONE)).toEqual({
      status: "unavailable",
      reason: "storage-read-failed",
      state: fallback,
    });
    expect(loadTrackerState(throwingStorage, NOW, TIME_ZONE)).toEqual(fallback);
    expect(saveTrackerState(fallback, throwingStorage)).toBe(false);
    expect(saveTrackerState(invalidState, new MemoryStorage())).toBe(false);
  });
});

describe("nutrition storage migration", () => {
  it("loads a version-one creatine journal as a migration without changing its history", () => {
    const storage = new MemoryStorage();
    const state = logDoseG(
      createInitialState(NOW, TIME_ZONE),
      25,
      "2026-07-14",
    );
    storage.setItem(TRACKER_STORAGE_KEY, JSON.stringify({ version: 1, state }));
    expect(loadTrackerStateResult(storage, NOW, TIME_ZONE)).toEqual({
      status: "loaded",
      source: "legacy",
      state,
    });
    expect(JSON.parse(storage.getItem(TRACKER_STORAGE_KEY)!).version).toBe(1);
  });
  it("round-trips optional protein settings and dated history in version two", () => {
    const storage = new MemoryStorage();
    const initial = createInitialState(NOW, TIME_ZONE);
    const state = {
      ...initial,
      profile: {
        ...initial.profile,
        protein: { enabled: true, dailyTargetG: 130 },
      },
      proteinDoses: [{ dateKey: "2026-07-15", grams: 50 }],
    };
    expect(saveTrackerState(state, storage)).toBe(true);
    expect(loadTrackerState(storage, NOW, TIME_ZONE)).toEqual(state);
    expect(JSON.parse(storage.getItem(TRACKER_STORAGE_KEY)!).version).toBe(2);
  });
});
