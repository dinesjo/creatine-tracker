import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { TrackerState } from "../domain/creatine";
import {
  createBackup,
  downloadText,
  exportDoseCsv,
  MAX_BACKUP_BYTES,
  mergeBackup,
  parseBackup,
} from "../storage/backup";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export function DataTools({
  tracker,
  todayKey,
  onImport,
  notify,
  saving = false,
  onDirtyChange,
}: {
  tracker: TrackerState;
  todayKey: string;
  onImport: (
    incoming: TrackerState,
    mode: "merge" | "replace",
  ) => Promise<void>;
  saving?: boolean;
  onDirtyChange: (dirty: boolean) => void;
  notify: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<TrackerState | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  useEffect(() => {
    onDirtyChange(reading || incoming !== null);
  }, [reading, incoming, onDirtyChange]);
  function exportJson() {
    setError("");
    try {
      downloadText(createBackup(tracker), `core-backup-${todayKey}.json`);
      notify("Backup download started. Keep it somewhere safe.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not export your backup.",
      );
    }
  }
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setReading(true);
    setError("");
    setMode("merge");
    try {
      if (file.size > MAX_BACKUP_BYTES)
        throw new Error("Choose a Core backup under 2 MB.");
      setIncoming(parseBackup(await file.text()));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not read this backup.",
      );
    } finally {
      setReading(false);
    }
  }
  const conflicts =
    incoming?.doses.filter((dose) =>
      tracker.doses.some((current) => current.dateKey === dose.dateKey),
    ).length ?? 0;
  const proteinConflicts =
    incoming?.proteinDoses?.filter((dose) =>
      tracker.proteinDoses?.some((current) => current.dateKey === dose.dateKey),
    ).length ?? 0;
  async function restore() {
    if (!incoming) return;
    try {
      if (mode === "merge") mergeBackup(tracker, incoming);
      // The caller creates a recovery copy from the latest locked snapshot.
      await onImport(incoming, mode);
      setIncoming(null);
      setError("");
      notify("Backup imported. The recovery-copy download was started.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not import this backup.",
      );
    }
  }
  return (
    <section className="paper data-card" aria-labelledby="data-title">
      <p className="eyebrow">Your data</p>
      <h2 id="data-title">Keep a copy.</h2>
      <p>
        Back up your profile and journal, or move them to another browser. Files
        stay on your device.
      </p>
      <div className="data-actions">
        <button className="button secondary" type="button" onClick={exportJson}>
          <Icon name="download" size={17} />
          Download backup
        </button>
        <button
          className="button secondary"
          type="button"
          disabled={reading || saving}
          onClick={() => input.current?.click()}
        >
          {reading ? "Reading backup…" : "Import backup"}
        </button>
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setError("");
            try {
              downloadText(
                exportDoseCsv(tracker),
                `core-journal-${todayKey}.csv`,
                "text/csv",
              );
              notify("CSV download started.");
            } catch (reason) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : "Could not export your journal.",
              );
            }
          }}
        >
          Export journal as CSV
          <Icon name="arrow" size={16} />
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={choose}
        aria-label="Choose a Core backup"
      />
      {error && !incoming && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {incoming && (
        <Modal
          title="Review your backup"
          onClose={() => {
            setIncoming(null);
            setError("");
          }}
        >
          <p className="modal-intro">
            This file contains {incoming.doses.length} daily entries and a{" "}
            {incoming.profile.dailyTargetG} g routine goal.
            {incoming.proteinDoses?.length
              ? ` It also contains ${incoming.proteinDoses.length} protein days.`
              : ""}
          </p>
          <fieldset className="import-options">
            <legend>How should these entries be imported?</legend>
            <label>
              <input
                type="radio"
                disabled={saving}
                name="import-mode"
                checked={mode === "merge"}
                onChange={() => setMode("merge")}
              />
              <span>
                <strong>Add missing days</strong>
                <small>
                  Keep your preferences and existing totals. {conflicts}{" "}
                  overlapping {conflicts === 1 ? "day stays" : "days stay"}{" "}
                  unchanged.
                  {incoming.proteinDoses?.length
                    ? ` Existing protein totals stay unchanged on ${proteinConflicts} overlapping days.`
                    : ""}
                </small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                disabled={saving}
                name="import-mode"
                checked={mode === "replace"}
                onChange={() => setMode("replace")}
              />
              <span>
                <strong>Replace with this backup</strong>
                <small>
                  Use the file’s profile and entire history. Your previous data
                  will be downloaded first.
                </small>
              </span>
            </label>
          </fieldset>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="button primary import-submit"
            onClick={() => void restore()}
            disabled={saving}
          >
            {mode === "merge" ? "Add missing entries" : "Replace from backup"}
            <Icon name="check" size={18} />
          </button>
          <p className="modal-footnote">
            You can restore the downloaded copy to reverse this import.
          </p>
        </Modal>
      )}
    </section>
  );
}
