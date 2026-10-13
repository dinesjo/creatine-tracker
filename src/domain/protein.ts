import {
  cloneProfile,
  isDateKey,
  isValidTrackerState,
  type TrackerState,
} from "./creatine";
export const MAX_DAILY_PROTEIN_G = 500;
export const DEFAULT_PROTEIN_GOAL_G = 120;
export function logProteinG(
  state: TrackerState,
  grams: number,
  dateKey: string,
  replace = false,
): TrackerState {
  if (!isValidTrackerState(state)) throw new Error("Invalid tracker state.");
  if (!isDateKey(dateKey)) throw new Error("Choose a valid calendar date.");
  if (!Number.isFinite(grams) || grams <= 0 || grams > MAX_DAILY_PROTEIN_G)
    throw new Error("Enter protein above 0 and no more than 500 grams.");
  const doses = state.proteinDoses ?? [];
  const existing = doses.find((dose) => dose.dateKey === dateKey);
  if (replace && !existing)
    throw new Error("This protein entry is no longer in the journal.");
  if (!existing && doses.length >= 5000)
    throw new Error(
      "The protein journal has reached its 5,000-day limit. Export a backup first.",
    );
  const rawTotal = replace ? grams : (existing?.grams ?? 0) + grams;
  if (rawTotal > MAX_DAILY_PROTEIN_G + 1e-9)
    throw new Error(
      "This would exceed the 500 g daily logging limit. Check the amount and date.",
    );
  const total = Math.min(rawTotal, MAX_DAILY_PROTEIN_G);
  return {
    ...state,
    profile: cloneProfile(state.profile),
    proteinDoses: [
      ...doses.filter((dose) => dose.dateKey !== dateKey),
      { dateKey, grams: total },
    ].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
  };
}
