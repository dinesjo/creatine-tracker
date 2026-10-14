import {
  cloneTrackerState,
  isValidTrackerState,
  type TrackerState,
} from "../domain/creatine";
import {
  loadTrackerStateResult,
  saveTrackerState,
  readRawTrackerData,
  type TrackerLoadResult,
  type StorageLike,
} from "./trackerStore";
export type StorageStatus =
  "saved" | "memory-only" | "recovery-needed" | "version-mismatch";
export type TrackerSession = {
  state: TrackerState;
  status: StorageStatus;
  blocked: boolean;
  knownSavedState?: TrackerState;
  externalChanged?: boolean;
};
export function statusForLoad(result: TrackerLoadResult): StorageStatus {
  return result.status === "loaded"
    ? "saved"
    : result.status === "unsupported"
      ? "version-mismatch"
      : result.status === "initial" || result.status === "unavailable"
        ? "memory-only"
        : "recovery-needed";
}
/** Read, validate and write in one critical section. Call under withTrackerLock. */
export function applyTrackerChange(
  session: TrackerSession,
  change: (state: TrackerState) => TrackerState,
  storage?: StorageLike,
): TrackerSession {
  let { state, blocked, status, knownSavedState, externalChanged } = session;
  if (!blocked && status === "saved") {
    const latest = loadTrackerStateResult(
      storage,
      new Date(),
      state.profile.timezone,
    );
    if (latest.status === "loaded") {
      state = latest.state;
      knownSavedState = latest.state;
    } else {
      // A cleared or unreadable snapshot must never be resurrected by this tab.
      blocked = true;
      status = statusForLoad(latest);
    }
  }
  if (!blocked && status === "memory-only") {
    const latest = loadTrackerStateResult(
      storage,
      new Date(),
      state.profile.timezone,
    );
    if (
      latest.status === "loaded" &&
      (!knownSavedState || !sameData(latest.state, knownSavedState))
    ) {
      blocked = true;
      externalChanged = true;
    } else if (
      latest.status !== "loaded" &&
      latest.status !== "initial" &&
      latest.status !== "unavailable"
    ) {
      blocked = true;
      status = statusForLoad(latest);
    }
  }
  const next = change(state);
  if (!isValidTrackerState(next))
    throw new Error(
      "This change produced invalid tracker data. Nothing was saved.",
    );
  if (!blocked)
    status = saveTrackerState(next, storage) ? "saved" : "memory-only";
  return {
    state: next,
    status,
    blocked,
    knownSavedState: status === "saved" ? next : knownSavedState,
    externalChanged: status === "saved" ? false : externalChanged,
  };
}
export async function withTrackerLock<T>(work: () => T): Promise<T> {
  let locks: LockManager | undefined;
  try {
    locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  } catch {
    /* Browser storage permissions can hide this API. */
  }
  if (!locks) return work();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  let entered = false;
  try {
    return await locks.request(
      "creatine-core-journal",
      { mode: "exclusive", signal: controller.signal },
      () => {
        entered = true;
        return work();
      },
    );
  } catch (error) {
    if (
      !entered &&
      error instanceof DOMException &&
      (error.name === "SecurityError" || error.name === "NotSupportedError")
    )
      return work();
    if (!entered && controller.signal.aborted)
      throw new Error("Another tab is still saving. Try again in a moment.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function sameData(a: TrackerState, b: TrackerState) {
  return (
    JSON.stringify(cloneTrackerState(a)) ===
    JSON.stringify(cloneTrackerState(b))
  );
}
export function reconcileStorageEvent(
  session: TrackerSession,
  latest: TrackerLoadResult,
  temporary: boolean,
): TrackerSession {
  if (latest.status === "loaded") {
    if (temporary && !sameData(session.state, latest.state))
      return {
        ...session,
        status: "memory-only",
        blocked: true,
        externalChanged: true,
      };
    return {
      state: latest.state,
      status: "saved",
      blocked: false,
      knownSavedState: latest.state,
    };
  }
  return {
    ...session,
    blocked: true,
    status: statusForLoad(latest),
  };
}
export function recoverTrackerSession(
  session: TrackerSession,
  preserveOriginal: (raw: string) => void,
  storage?: StorageLike,
): TrackerSession {
  const latest = loadTrackerStateResult(
    storage,
    new Date(),
    session.state.profile.timezone,
  );
  if (latest.status === "loaded")
    throw new Error(
      "Valid saved data is already available. Keep a backup of this temporary tracker before loading saved history.",
    );
  if (latest.status === "unsupported")
    throw new Error(
      "This saved data uses another app version. Update Core to read it; it has not been replaced.",
    );
  const original = readRawTrackerData(storage);
  if (!original.ok)
    throw new Error(
      "The original browser data could not be read. It has not been replaced.",
    );
  if (original.raw !== null) preserveOriginal(original.raw);
  // setItem is atomic on failure. Never delete the original before this write.
  if (!saveTrackerState(session.state, storage))
    throw new Error(
      "Storage could not be updated. The original data is still preserved.",
    );
  return {
    state: session.state,
    status: "saved",
    blocked: false,
    knownSavedState: session.state,
  };
}
export function loadSavedSession(
  session: TrackerSession,
  preserveTemporary: (state: TrackerState) => void,
  storage?: StorageLike,
): TrackerSession {
  const latest = loadTrackerStateResult(
    storage,
    new Date(),
    session.state.profile.timezone,
  );
  if (latest.status !== "loaded")
    throw new Error(
      "Valid saved history is not available. Your temporary tracker is still here.",
    );
  preserveTemporary(session.state);
  return {
    state: latest.state,
    status: "saved",
    blocked: false,
    knownSavedState: latest.state,
  };
}
