import {
  isValidTrackerState,
  logDoseG,
  replaceDoseG,
  type TrackerState,
} from "./creatine";
import { logProteinG } from "./protein";
export type JournalKind = "creatine" | "protein";
export type JournalChange = {
  kind: JournalKind;
  entries: { dateKey: string; before: number; after: number }[];
};
function journalKey(kind: JournalKind) {
  return kind === "protein" ? "proteinDoses" : "doses";
}
export function journalTotal(
  state: TrackerState,
  kind: JournalKind,
  date: string,
): number {
  return (
    (state[journalKey(kind)] ?? []).find((entry) => entry.dateKey === date)
      ?.grams ?? 0
  );
}
/** Replace one day's amount or move it, explicitly adding to any destination total. */
export function editJournalTotal(
  state: TrackerState,
  edit: {
    kind: JournalKind;
    sourceDate: string;
    destinationDate: string;
    grams: number;
    expectedSourceTotal: number;
    expectedDestinationTotal: number;
  },
): { state: TrackerState; change: JournalChange } {
  if (!isValidTrackerState(state)) throw new Error("Invalid tracker state.");
  const { kind, sourceDate, destinationDate, grams } = edit;
  const source = journalTotal(state, kind, sourceDate);
  const destination = journalTotal(state, kind, destinationDate);
  if (source === 0 || source !== edit.expectedSourceTotal)
    throw new Error(
      "This entry changed while you were editing. Close and reopen it to review the latest total.",
    );
  const moving = sourceDate !== destinationDate;
  if (moving && destination !== edit.expectedDestinationTotal)
    throw new Error(
      "The destination entry changed while you were editing. Review its updated total before saving again.",
    );
  const key = journalKey(kind);
  const base = moving
    ? {
        ...state,
        [key]: (state[key] ?? []).filter(
          (entry) => entry.dateKey !== sourceDate,
        ),
      }
    : state;
  const next =
    kind === "protein"
      ? logProteinG(base, grams, destinationDate, !moving)
      : moving
        ? logDoseG(base, grams, destinationDate)
        : replaceDoseG(base, grams, destinationDate);
  return {
    state: next,
    change: {
      kind,
      entries: [
        ...(moving ? [{ dateKey: sourceDate, before: source, after: 0 }] : []),
        {
          dateKey: destinationDate,
          before: destination,
          after: journalTotal(next, kind, destinationDate),
        },
      ],
    },
  };
}
/** Undo all affected dates together only while every recorded result still matches. */
export function restoreJournalChange(
  state: TrackerState,
  change: JournalChange,
): TrackerState | null {
  if (!isValidTrackerState(state)) throw new Error("Invalid tracker state.");
  if (
    change.entries.some(
      (entry) =>
        journalTotal(state, change.kind, entry.dateKey) !== entry.after,
    )
  )
    return null;
  const affected = new Set(change.entries.map((entry) => entry.dateKey));
  const key = journalKey(change.kind);
  const next = {
    ...state,
    [key]: [
      ...(state[key] ?? []).filter((entry) => !affected.has(entry.dateKey)),
      ...change.entries
        .filter((entry) => entry.before > 0)
        .map((entry) => ({ dateKey: entry.dateKey, grams: entry.before })),
    ].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
  };
  if (!isValidTrackerState(next))
    throw new Error(
      "Undo would exceed this journal’s capacity. Export a backup before removing an entry to make room.",
    );
  return next;
}
