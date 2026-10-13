import {
  createDefaultProfile,
  cloneTrackerState,
  createInitialState,
  getSystemTimeZone,
  isIanaTimeZone,
  isValidDoseEntry,
  isValidProfile,
  isValidTrackerState,
  type DoseEntry,
  type Profile,
  type TrackerState,
} from "../domain/creatine";

export const TRACKER_STORAGE_KEY = "creatine-tracker:state";
export const TRACKER_STORAGE_VERSION = 2;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

interface StoredEnvelope {
  version: 2;
  state: TrackerState;
}

export type TrackerLoadResult =
  | {
      status: "loaded";
      source: "current" | "legacy";
      state: TrackerState;
    }
  | {
      status: "initial";
      state: TrackerState;
    }
  | {
      status: "corrupt";
      state: TrackerState;
    }
  | {
      status: "unsupported";
      storedVersion: unknown;
      state: TrackerState;
    }
  | {
      status: "invalid";
      state: TrackerState;
    }
  | {
      status: "unavailable";
      reason: "storage-unavailable" | "storage-read-failed";
      state: TrackerState;
    };

type DecodedStoredState =
  | {
      status: "loaded";
      source: "current" | "legacy";
      state: TrackerState;
    }
  | {
      status: "unsupported";
      storedVersion: unknown;
    }
  | {
      status: "invalid";
    };

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cloneState(state: TrackerState): TrackerState {
  return cloneTrackerState(state);
}

function defaultStorage(): StorageLike | undefined {
  try {
    const candidate = (
      globalThis as typeof globalThis & {
        localStorage?: StorageLike;
      }
    ).localStorage;

    return candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function"
      ? candidate
      : undefined;
  } catch {
    return undefined;
  }
}

function decodeCurrent(value: unknown): TrackerState | null {
  if (!isRecord(value) || value.version !== TRACKER_STORAGE_VERSION)
    return null;
  if (!isValidTrackerState(value.state)) return null;
  return cloneState(value.state);
}

function migrateLegacyProfile(
  value: unknown,
  fallback: Profile,
): Profile | null {
  if (!isRecord(value)) return null;

  const candidate: Profile = {
    weightKg:
      typeof value.weightKg === "number"
        ? value.weightKg
        : typeof value.bodyWeightKg === "number"
          ? value.bodyWeightKg
          : fallback.weightKg,
    sex: value.sex === undefined ? fallback.sex : (value.sex as Profile["sex"]),
    dailyTargetG:
      typeof value.dailyTargetG === "number"
        ? value.dailyTargetG
        : typeof value.dailyDoseG === "number"
          ? value.dailyDoseG
          : fallback.dailyTargetG,
    timezone:
      typeof value.timezone === "string"
        ? value.timezone
        : typeof value.timeZone === "string"
          ? value.timeZone
          : fallback.timezone,
  };

  if (value.age !== undefined) candidate.age = value.age as number;
  if (value.skeletalMuscleMassKg !== undefined) {
    candidate.skeletalMuscleMassKg = value.skeletalMuscleMassKg as number;
  }
  return isValidProfile(candidate) ? candidate : null;
}

function migrateLegacyDose(value: unknown): DoseEntry | null {
  if (!isRecord(value)) return null;
  if (value.unit !== undefined && value.unit !== "g") return null;

  const candidate: DoseEntry = {
    dateKey:
      typeof value.dateKey === "string"
        ? value.dateKey
        : typeof value.date === "string"
          ? value.date
          : "",
    grams:
      typeof value.grams === "number"
        ? value.grams
        : typeof value.amountG === "number"
          ? value.amountG
          : typeof value.amount === "number"
            ? value.amount
            : Number.NaN,
  };

  return isValidDoseEntry(candidate) ? candidate : null;
}

function migrateLegacy(
  value: unknown,
  fallbackTimezone: string,
): TrackerState | null {
  if (!isRecord(value)) return null;
  if ("version" in value && value.version !== 0) return null;

  const source = isRecord(value.state) ? value.state : value;
  const fallbackProfile = createDefaultProfile(fallbackTimezone);
  const profile = migrateLegacyProfile(source.profile, fallbackProfile);
  if (!profile) return null;

  const rawDoses = Array.isArray(source.doses)
    ? source.doses
    : Array.isArray(source.logs)
      ? source.logs
      : Array.isArray(source.entries)
        ? source.entries
        : [];
  const migratedDoses = rawDoses.map(migrateLegacyDose);
  if (migratedDoses.some((dose) => dose === null)) return null;

  const totals = new Map<string, number>();
  for (const dose of migratedDoses as DoseEntry[]) {
    totals.set(dose.dateKey, (totals.get(dose.dateKey) ?? 0) + dose.grams);
  }

  const doses = [...totals.entries()]
    .map(([dateKey, grams]) => ({ dateKey, grams }))
    .sort((left, right) => left.dateKey.localeCompare(right.dateKey));
  const state: TrackerState = { profile, doses };

  return isValidTrackerState(state) ? state : null;
}

function decodeStoredState(
  value: unknown,
  fallbackTimezone: string,
): DecodedStoredState {
  if (isRecord(value) && "version" in value) {
    if (value.version === TRACKER_STORAGE_VERSION) {
      const state = decodeCurrent(value);
      return state
        ? { status: "loaded", source: "current", state }
        : { status: "invalid" };
    }

    if (value.version === 1) {
      return isValidTrackerState(value.state)
        ? { status: "loaded", source: "legacy", state: cloneState(value.state) }
        : { status: "invalid" };
    }

    if (value.version !== 0) {
      return { status: "unsupported", storedVersion: value.version };
    }
  }

  const state = migrateLegacy(value, fallbackTimezone);
  return state
    ? { status: "loaded", source: "legacy", state }
    : { status: "invalid" };
}

/**
 * Loads tracker state without mutating storage and reports why a fallback was
 * needed. Callers should only auto-save the returned fallback for `initial`;
 * `corrupt`, `unsupported`, and `invalid` deliberately leave the stored value
 * untouched so it can be recovered or handled explicitly.
 */
export function loadTrackerStateResult(
  storage: StorageLike | undefined = defaultStorage(),
  now = new Date(),
  fallbackTimezone = getSystemTimeZone(),
): TrackerLoadResult {
  const safeFallbackTimezone = isIanaTimeZone(fallbackTimezone)
    ? fallbackTimezone
    : "UTC";
  const fallback = createInitialState(now, safeFallbackTimezone);
  if (!storage) {
    return {
      status: "unavailable",
      reason: "storage-unavailable",
      state: fallback,
    };
  }

  let serialized: string | null;
  try {
    serialized = storage.getItem(TRACKER_STORAGE_KEY);
  } catch {
    return {
      status: "unavailable",
      reason: "storage-read-failed",
      state: fallback,
    };
  }

  if (serialized === null) return { status: "initial", state: fallback };

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    return { status: "corrupt", state: fallback };
  }

  const decoded = decodeStoredState(parsed, safeFallbackTimezone);
  if (decoded.status === "loaded") return decoded;
  if (decoded.status === "unsupported") {
    return { ...decoded, state: fallback };
  }
  return { status: "invalid", state: fallback };
}

export function loadTrackerState(
  storage: StorageLike | undefined = defaultStorage(),
  now = new Date(),
  fallbackTimezone = getSystemTimeZone(),
): TrackerState {
  return loadTrackerStateResult(storage, now, fallbackTimezone).state;
}

export function saveTrackerState(
  state: TrackerState,
  storage: StorageLike | undefined = defaultStorage(),
): boolean {
  if (!storage || !isValidTrackerState(state)) return false;

  const envelope: StoredEnvelope = {
    version: TRACKER_STORAGE_VERSION,
    state: cloneState(state),
  };

  try {
    storage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function clearTrackerState(
  storage: StorageLike | undefined = defaultStorage(),
): boolean {
  if (!storage?.removeItem) return false;

  try {
    storage.removeItem(TRACKER_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function readRawTrackerData(
  storage: StorageLike | undefined = defaultStorage(),
): { ok: true; raw: string | null } | { ok: false } {
  try {
    return storage
      ? { ok: true, raw: storage.getItem(TRACKER_STORAGE_KEY) }
      : { ok: false };
  } catch {
    return { ok: false };
  }
}
