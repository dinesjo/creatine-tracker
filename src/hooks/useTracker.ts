import { useCallback, useEffect, useRef, useState } from "react";
import type { TrackerState } from "../domain/creatine";
import {
  clearTrackerState,
  loadTrackerStateResult,
  saveTrackerState,
  TRACKER_STORAGE_KEY,
} from "../storage/trackerStore";
export type StorageStatus = "saved" | "memory-only" | "recovery-needed";
export function useTracker() {
  const [load] = useState(() => loadTrackerStateResult());
  const [tracker, setTracker] = useState(load.state);
  const current = useRef(tracker);
  const blocked = useRef(load.status !== "loaded" && load.status !== "initial");
  const initialized = useRef(false);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>(
    load.status === "corrupt" ||
      load.status === "unsupported" ||
      load.status === "invalid"
      ? "recovery-needed"
      : load.status === "unavailable"
        ? "memory-only"
        : "saved",
  );
  const update = useCallback(
    (change: (state: TrackerState) => TrackerState) => {
      const next = change(current.current);
      current.current = next;
      setTracker(next);
      if (!blocked.current)
        setStorageStatus(saveTrackerState(next) ? "saved" : "memory-only");
    },
    [],
  );
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      // Opening a current snapshot is read-only: another tab may have saved
      // newer data between the initial render and this effect.
      if (
        !blocked.current &&
        (load.status === "initial" ||
          (load.status === "loaded" && load.source === "legacy"))
      ) {
        setStorageStatus(
          saveTrackerState(current.current) ? "saved" : "memory-only",
        );
      }
    }
    const sync = (event: StorageEvent) => {
      if (event.key !== TRACKER_STORAGE_KEY) return;
      const result = loadTrackerStateResult();
      if (result.status === "loaded") {
        current.current = result.state;
        setTracker(result.state);
        blocked.current = false;
        setStorageStatus("saved");
      } else {
        // Preserve unreadable values and avoid resurrecting data cleared elsewhere.
        blocked.current = true;
        setStorageStatus(
          result.status === "unavailable" || result.status === "initial"
            ? "memory-only"
            : "recovery-needed",
        );
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function recoverStorage() {
    if (
      !window.confirm(
        "Replace unreadable saved data with the tracker currently shown? Preserve the original browser data first if you need it.",
      )
    )
      return;
    if (!clearTrackerState()) {
      setStorageStatus("memory-only");
      return;
    }
    blocked.current = false;
    setStorageStatus(
      saveTrackerState(current.current) ? "saved" : "memory-only",
    );
  }
  return { tracker, update, storageStatus, recoverStorage };
}
