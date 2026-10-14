import {
  cloneTrackerState,
  cloneProfile,
  isValidTrackerState,
  type TrackerState,
} from "../domain/creatine";

export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
export type TrackerBackup = {
  format: "creatine-core-backup";
  version: 2;
  exportedAt: string;
  state: TrackerState;
};

export function createBackup(state: TrackerState, now = new Date()): string {
  if (!isValidTrackerState(state))
    throw new Error(
      "The current tracker cannot be exported because it is invalid.",
    );
  return JSON.stringify(
    {
      format: "creatine-core-backup",
      version: 2,
      exportedAt: now.toISOString(),
      state: cloneTrackerState(state),
    } satisfies TrackerBackup,
    null,
    2,
  );
}
export function parseBackup(text: string): TrackerState {
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES)
    throw new Error(
      "This file is too large. Choose a Core JSON backup under 2 MB.",
    );
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("This is not valid JSON. Choose a Core backup file.");
  }
  if (!value || typeof value !== "object")
    throw new Error("This file is not a Core backup.");
  const backup = value as {
    format?: unknown;
    version?: unknown;
    state?: unknown;
  };
  if (
    backup.format !== "creatine-core-backup" ||
    (backup.version !== 1 && backup.version !== 2)
  )
    throw new Error("This backup format or version is not supported.");
  if (!isValidTrackerState(backup.state))
    throw new Error(
      "The backup contains invalid profile details or daily entries. Nothing was imported.",
    );
  // Only validated properties are retained; never return the untrusted object itself.
  return cloneTrackerState(backup.state);
}
export function mergeBackup(
  current: TrackerState,
  incoming: TrackerState,
): TrackerState {
  if (!isValidTrackerState(current) || !isValidTrackerState(incoming))
    throw new Error("Invalid tracker data.");
  const dates = new Set(current.doses.map((dose) => dose.dateKey));
  const merged = {
    profile: cloneProfile(current.profile),
    doses: [
      ...current.doses,
      ...incoming.doses.filter((dose) => !dates.has(dose.dateKey)),
    ].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
  };
  if (
    current.proteinDoses !== undefined ||
    incoming.proteinDoses !== undefined
  ) {
    const proteinDates = new Set(
      (current.proteinDoses ?? []).map((dose) => dose.dateKey),
    );
    Object.assign(merged, {
      proteinDoses: [
        ...(current.proteinDoses ?? []),
        ...(incoming.proteinDoses ?? []).filter(
          (dose) => !proteinDates.has(dose.dateKey),
        ),
      ].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
    });
  }
  if (!isValidTrackerState(merged))
    throw new Error(
      "The merged journal exceeds the 5,000-day limit. Nothing was imported.",
    );
  return merged;
}
export function exportDoseCsv(state: TrackerState): string {
  if (!isValidTrackerState(state)) throw new Error("Invalid tracker data.");
  if (state.proteinDoses?.length) {
    const creatine = new Map(
      state.doses.map((dose) => [dose.dateKey, dose.grams]),
    );
    const protein = new Map(
      state.proteinDoses.map((dose) => [dose.dateKey, dose.grams]),
    );
    const dates = [...new Set([...creatine.keys(), ...protein.keys()])].sort();
    return (
      [
        "date,creatine_grams,protein_grams",
        ...dates.map(
          (date) =>
            `${date},${creatine.get(date) ?? ""},${protein.get(date) ?? ""}`,
        ),
      ].join("\r\n") + "\r\n"
    );
  }
  return (
    [
      "date,creatine_grams",
      ...[...state.doses]
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
        .map((dose) => `${dose.dateKey},${dose.grams}`),
    ].join("\r\n") + "\r\n"
  );
}
export function downloadText(
  text: string,
  filename: string,
  mime = "application/json",
) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  let started = false;
  try {
    document.body.append(link);
    link.click();
    started = true;
  } finally {
    link.remove();
    // Revoking immediately can cancel a started download in Safari.
    if (started) window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    else URL.revokeObjectURL(url);
  }
}
