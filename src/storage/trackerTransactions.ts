import { isValidTrackerState, type TrackerState } from "../domain/creatine";
import {
  loadTrackerStateResult,
  saveTrackerState,
  type StorageLike,
} from "./trackerStore";
export type StorageStatus = "saved" | "memory-only" | "recovery-needed";
export type TrackerSession = {
  state: TrackerState;
  status: StorageStatus;
  blocked: boolean;
};
/** Read, validate and write in one critical section. Call under withTrackerLock. */
export function applyTrackerChange(
  session: TrackerSession,
  change: (state: TrackerState) => TrackerState,
  storage?: StorageLike,
): TrackerSession {
  let { state, blocked, status } = session;
  if (!blocked && status === "saved") {
    const latest = loadTrackerStateResult(
      storage,
      new Date(),
      state.profile.timezone,
    );
    if (latest.status === "loaded") state = latest.state;
    else {
      // A cleared or unreadable snapshot must never be resurrected by this tab.
      blocked = true;
      status =
        latest.status === "initial" || latest.status === "unavailable"
          ? "memory-only"
          : "recovery-needed";
    }
  }
  const next = change(state);
  if (!isValidTrackerState(next))
    throw new Error(
      "This change produced invalid tracker data. Nothing was saved.",
    );
  if (!blocked)
    status = saveTrackerState(next, storage) ? "saved" : "memory-only";
  return { state: next, status, blocked };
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
