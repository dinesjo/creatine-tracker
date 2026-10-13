import { useCallback, useEffect, useRef, useState } from "react";
import type { TrackerState } from "../domain/creatine";
import {
  clearTrackerState,
  loadTrackerStateResult,
  saveTrackerState,
  TRACKER_STORAGE_KEY,
} from "../storage/trackerStore";
import {
  applyTrackerChange,
  withTrackerLock,
  type StorageStatus,
  type TrackerSession,
} from "../storage/trackerTransactions";
export type { StorageStatus } from "../storage/trackerTransactions";
export function useTracker() {
  const [load] = useState(() => loadTrackerStateResult());
  const initialStatus: StorageStatus =
    load.status === "corrupt" ||
    load.status === "unsupported" ||
    load.status === "invalid"
      ? "recovery-needed"
      : load.status === "unavailable"
        ? "memory-only"
        : "saved";
  const [tracker, setTracker] = useState(load.state);
  const [storageStatus, setStorageStatus] = useState(initialStatus);
  const current = useRef<TrackerSession>({
    state: load.state,
    status: initialStatus,
    blocked: load.status !== "loaded" && load.status !== "initial",
  });
  const initialized = useRef(false),
    pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const publish = useCallback((session: TrackerSession) => {
    current.current = session;
    setTracker(session.state);
    setStorageStatus(session.status);
  }, []);
  const update = useCallback(
    async (change: (state: TrackerState) => TrackerState) => {
      if (pending.current)
        throw new Error(
          "A change is still being saved. Try again in a moment.",
        );
      pending.current = true;
      setSaving(true);
      try {
        return await withTrackerLock(() => {
          const next = applyTrackerChange(current.current, change);
          publish(next);
          return next.state;
        });
      } finally {
        pending.current = false;
        setSaving(false);
      }
    },
    [publish],
  );
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      if (
        !current.current.blocked &&
        (load.status === "initial" ||
          (load.status === "loaded" && load.source === "legacy"))
      ) {
        void withTrackerLock(() => {
          const latest = loadTrackerStateResult();
          if (latest.status === "loaded") {
            const saved =
              latest.source === "current" || saveTrackerState(latest.state);
            publish({
              state: latest.state,
              status: saved ? "saved" : "memory-only",
              blocked: false,
            });
          } else if (latest.status === "initial" && load.status === "initial") {
            publish({
              ...current.current,
              status: saveTrackerState(current.current.state)
                ? "saved"
                : "memory-only",
            });
          } else {
            publish({
              ...current.current,
              blocked: true,
              status:
                latest.status === "initial" || latest.status === "unavailable"
                  ? "memory-only"
                  : "recovery-needed",
            });
          }
        }).catch(() =>
          publish({ ...current.current, status: "memory-only", blocked: true }),
        );
      }
    }
    const sync = (event: StorageEvent) => {
      if (event.key !== TRACKER_STORAGE_KEY && event.key !== null) return;
      const result = loadTrackerStateResult();
      if (result.status === "loaded")
        publish({ state: result.state, status: "saved", blocked: false });
      else
        publish({
          ...current.current,
          blocked: true,
          status:
            result.status === "unavailable" || result.status === "initial"
              ? "memory-only"
              : "recovery-needed",
        });
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [publish]);
  async function recoverStorage() {
    if (
      !window.confirm(
        "Replace unreadable saved data with the tracker currently shown? Preserve the original browser data first if you need it.",
      )
    )
      return;
    try {
      await withTrackerLock(() => {
        if (!clearTrackerState()) {
          publish({ ...current.current, status: "memory-only" });
          return;
        }
        publish({
          ...current.current,
          blocked: false,
          status: saveTrackerState(current.current.state)
            ? "saved"
            : "memory-only",
        });
      });
    } catch {
      publish({ ...current.current, status: "memory-only" });
    }
  }
  return { tracker, update, saving, storageStatus, recoverStorage };
}
