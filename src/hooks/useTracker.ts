import { useCallback, useEffect, useRef, useState } from "react";
import { toDateKey, type TrackerState } from "../domain/creatine";
import {
  readRawTrackerData,
  loadTrackerStateResult,
  saveTrackerState,
  TRACKER_STORAGE_KEY,
} from "../storage/trackerStore";
import {
  applyTrackerChange,
  reconcileStorageEvent,
  recoverTrackerSession,
  loadSavedSession,
  withTrackerLock,
  type StorageStatus,
  type TrackerSession,
} from "../storage/trackerTransactions";
import { createBackup, downloadText } from "../storage/backup";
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
    knownSavedState: load.status === "loaded" ? load.state : undefined,
  });
  const initialized = useRef(false),
    pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const temporary = useRef(false);
  const [memoryDirty, setMemoryDirty] = useState(false);
  const [externalSavedChange, setExternalSavedChange] = useState(false);
  const publish = useCallback((session: TrackerSession) => {
    current.current =
      session.status === "saved"
        ? { ...session, knownSavedState: session.state }
        : session;
    setExternalSavedChange(Boolean(session.externalChanged));
    if (session.status === "saved") {
      temporary.current = false;
      setMemoryDirty(false);
    }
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
          if (next.status !== "saved" && next.state !== current.current.state) {
            temporary.current = true;
            setMemoryDirty(true);
          }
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
      publish(
        reconcileStorageEvent(current.current, result, temporary.current),
      );
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [publish]);
  function backupName(prefix: string) {
    return `${prefix}-${toDateKey(new Date(), current.current.state.profile.timezone)}.json`;
  }
  function downloadTemporary() {
    downloadText(
      createBackup(current.current.state),
      backupName("core-temporary"),
    );
  }
  function downloadOriginal() {
    const original = readRawTrackerData();
    if (!original.ok || original.raw === null)
      throw new Error("Original saved data is not available to download.");
    downloadText(original.raw, backupName("core-original-saved-data"));
  }
  async function recoverStorage() {
    if (pending.current)
      return "A change is still being saved. Try again in a moment.";
    if (
      !window.confirm(
        "Start a download of the original saved data, then replace browser storage with the tracker currently shown?",
      )
    )
      return "";
    pending.current = true;
    setSaving(true);
    try {
      await withTrackerLock(() =>
        publish(
          recoverTrackerSession(current.current, (raw) =>
            downloadText(raw, backupName("core-original-saved-data")),
          ),
        ),
      );
      return "Browser storage recovered.";
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "Could not recover browser storage.";
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  async function loadSavedHistory() {
    if (pending.current)
      return "A change is still being saved. Try again in a moment.";
    if (
      !window.confirm(
        "Start a backup download of this temporary tracker, then load the latest saved history?",
      )
    )
      return "";
    pending.current = true;
    setSaving(true);
    try {
      await withTrackerLock(() =>
        publish(
          loadSavedSession(current.current, (state) =>
            downloadText(
              createBackup(state),
              backupName("core-before-loading-saved"),
            ),
          ),
        ),
      );
      return "Saved history loaded. Keep the temporary-tracker backup.";
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "Could not load saved history.";
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  return {
    tracker,
    update,
    saving,
    storageStatus,
    recoverStorage,
    memoryDirty,
    externalSavedChange,
    downloadTemporary,
    downloadOriginal,
    loadSavedHistory,
  };
}
