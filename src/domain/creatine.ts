export const CREATINE_MODEL = {
  routineMinimumGPerDay: 3,
  routineReferenceGPerDay: 5,
  maintenanceReferenceGPerDay: 2,
  routineFillDays: 28,
  loadingGPerKgPerDay: 0.3,
  loadingReferenceDays: 6,
  loadingFillDays: 6,
  washoutDays: 35,
  washoutRangeDays: [28, 42] as const,
  centralBaselineSaturationPercent: 75,
  baselineConcentrationMmolPerKgDry: 120,
  upperConcentrationMmolPerKgDry: 160,
  baselineCreatineGPerKgWetSkeletalMuscle: 4.3,
} as const;

export const ESTIMATE_DISCLAIMER =
  "This is a protocol-calibrated estimate of progress from ingested creatine, not a measurement of creatine grams in the body or medical advice.";

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const MAX_SINGLE_DOSE_G = 100;
const MODEL_EPSILON = 1e-9;

export interface Profile {
  weightKg: number;
  age?: number;
  skeletalMuscleMassKg?: number;
  sex: "male" | "female" | "unspecified";
  dailyTargetG: number;
  timezone: string;
  protein?: { enabled: boolean; dailyTargetG: number };
}

export interface DoseEntry {
  dateKey: string;
  grams: number;
}

export interface TrackerState {
  profile: Profile;
  doses: DoseEntry[];
  proteinDoses?: DoseEntry[];
}

export interface DoseInput {
  dateKey: string;
  amount: number;
  unit: "g";
}

export interface CreatineEstimate {
  todayKey: string;
  todayDoseG: number;
  remainingTodayG: number;
  fillFraction: number;
  referenceScalePercent: number;
  referenceConcentrationMmolPerKgDry: number;
  referenceConcentrationRemainingMmolPerKgDry: number;
  referenceMusclePoolBaselineG?: number;
  referenceMusclePoolCurrentG?: number;
  referenceMusclePoolUpperG?: number;
  referenceMusclePoolGapG?: number;
  loadingReferenceGPerDay: number;
  loadingReferenceTotalG: number;
  loadingReferencePlannedIntakeRemainingG: number;
  routineDoseG: number;
  routineDaysRemaining: number;
  routinePlannedIntakeRemainingG: number;
  projectedTargetDate: string;
  washoutEstimateDays: number;
  washoutRangeDays: readonly [number, number];
  disclaimer: string;
}

function parseDateKey(value: string): Date | null {
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

export function isDateKey(value: unknown): value is string {
  return typeof value === "string" && parseDateKey(value) !== null;
}

export function isIanaTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0) return false;

  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

export function getSystemTimeZone(): string {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isIanaTimeZone(timeZone) ? timeZone : "UTC";
  } catch {
    return "UTC";
  }
}

export function toDateKey(date: Date, timeZone: string): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError("date must be a valid Date");
  }
  if (!isIanaTimeZone(timeZone)) {
    throw new RangeError(`Invalid IANA time zone: ${String(timeZone)}`);
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    calendar: "iso8601",
    numberingSystem: "latn",
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

export function shiftDateKey(dateKey: string, days: number): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) throw new RangeError(`Invalid date key: ${String(dateKey)}`);
  if (!Number.isSafeInteger(days))
    throw new TypeError("days must be an integer");

  parsed.setUTCDate(parsed.getUTCDate() + days);
  const result = [
    String(parsed.getUTCFullYear()).padStart(4, "0"),
    String(parsed.getUTCMonth() + 1).padStart(2, "0"),
    String(parsed.getUTCDate()).padStart(2, "0"),
  ].join("-");
  if (!isDateKey(result))
    throw new RangeError("Date is outside the supported calendar range");
  return result;
}

export function reconcileDoseDateAfterRollover(
  currentDateKey: string,
  previousTodayKey: string,
  nextTodayKey: string,
  wasManuallySelected: boolean,
): string {
  if (![currentDateKey, previousTodayKey, nextTodayKey].every(isDateKey)) {
    throw new RangeError("Expected valid date keys");
  }

  if (currentDateKey > nextTodayKey) return nextTodayKey;
  if (
    !wasManuallySelected &&
    previousTodayKey !== nextTodayKey &&
    currentDateKey === previousTodayKey
  ) {
    return nextTodayKey;
  }

  return currentDateKey;
}

export function formatDateKey(
  dateKey: string,
  locale?: Intl.LocalesArgument,
): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) throw new RangeError(`Invalid date key: ${String(dateKey)}`);

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(parsed);
}

function daysBetween(from: string, to: string): number {
  const fromDate = parseDateKey(from);
  const toDate = parseDateKey(to);
  if (!fromDate || !toDate) throw new RangeError("Expected valid date keys");
  return Math.round((toDate.getTime() - fromDate.getTime()) / DAY_MS);
}

export function createDefaultProfile(timezone = getSystemTimeZone()): Profile {
  if (!isIanaTimeZone(timezone)) {
    throw new RangeError(`Invalid IANA time zone: ${String(timezone)}`);
  }

  return {
    weightKg: 75,
    sex: "unspecified",
    dailyTargetG: CREATINE_MODEL.routineReferenceGPerDay,
    timezone,
  };
}

export function createInitialState(
  now = new Date(),
  timezone = getSystemTimeZone(),
): TrackerState {
  const profile = createDefaultProfile(timezone);
  // Validate the supplied clock without inventing any dose history.
  toDateKey(now, profile.timezone);

  return {
    profile,
    doses: [],
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isValidProfile(value: unknown): value is Profile {
  if (!value || typeof value !== "object") return false;
  const profile = value as Partial<Profile>;

  return (
    isFiniteNumber(profile.weightKg) &&
    profile.weightKg >= 20 &&
    profile.weightKg <= 400 &&
    (profile.age === undefined ||
      (Number.isSafeInteger(profile.age) &&
        profile.age >= 1 &&
        profile.age <= 125)) &&
    (profile.skeletalMuscleMassKg === undefined ||
      (isFiniteNumber(profile.skeletalMuscleMassKg) &&
        profile.skeletalMuscleMassKg >= 5 &&
        profile.skeletalMuscleMassKg <= 100 &&
        profile.skeletalMuscleMassKg <= profile.weightKg)) &&
    (profile.sex === "male" ||
      profile.sex === "female" ||
      profile.sex === "unspecified") &&
    (profile.protein === undefined ||
      (profile.protein !== null &&
        typeof profile.protein === "object" &&
        typeof profile.protein.enabled === "boolean" &&
        isFiniteNumber(profile.protein.dailyTargetG) &&
        profile.protein.dailyTargetG >= 20 &&
        profile.protein.dailyTargetG <= 500)) &&
    isFiniteNumber(profile.dailyTargetG) &&
    profile.dailyTargetG >= CREATINE_MODEL.routineMinimumGPerDay &&
    profile.dailyTargetG <= CREATINE_MODEL.routineReferenceGPerDay &&
    isIanaTimeZone(profile.timezone)
  );
}

export function isValidDoseEntry(value: unknown): value is DoseEntry {
  if (!value || typeof value !== "object") return false;
  const dose = value as Partial<DoseEntry>;

  return (
    isDateKey(dose.dateKey) &&
    isFiniteNumber(dose.grams) &&
    dose.grams > 0 &&
    dose.grams <= MAX_SINGLE_DOSE_G
  );
}

export function isValidTrackerState(value: unknown): value is TrackerState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<TrackerState>;

  const hasUniqueDoseDates =
    Array.isArray(state.doses) &&
    new Set(
      state.doses
        .filter((dose): dose is DoseEntry => isValidDoseEntry(dose))
        .map((dose) => dose.dateKey),
    ).size === state.doses.length;

  return (
    isValidProfile(state.profile) &&
    Array.isArray(state.doses) &&
    state.doses.length <= 5_000 &&
    state.doses.every(isValidDoseEntry) &&
    hasUniqueDoseDates &&
    (state.proteinDoses === undefined ||
      (Array.isArray(state.proteinDoses) &&
        state.proteinDoses.length <= 5_000 &&
        state.proteinDoses.every(
          (dose) =>
            dose &&
            isDateKey(dose.dateKey) &&
            isFiniteNumber(dose.grams) &&
            dose.grams > 0 &&
            dose.grams <= 500,
        ) &&
        new Set(state.proteinDoses.map((dose) => dose.dateKey)).size ===
          state.proteinDoses.length))
  );
}

export function cloneProfile(profile: Profile): Profile {
  return {
    weightKg: profile.weightKg,
    sex: profile.sex,
    dailyTargetG: profile.dailyTargetG,
    timezone: profile.timezone,
    ...(profile.age === undefined ? {} : { age: profile.age }),
    ...(profile.skeletalMuscleMassKg === undefined
      ? {}
      : { skeletalMuscleMassKg: profile.skeletalMuscleMassKg }),
    ...(profile.protein === undefined
      ? {}
      : {
          protein: {
            enabled: profile.protein.enabled,
            dailyTargetG: profile.protein.dailyTargetG,
          },
        }),
  };
}

export function cloneTrackerState(state: TrackerState): TrackerState {
  return {
    profile: cloneProfile(state.profile),
    doses: state.doses.map((dose) => ({
      dateKey: dose.dateKey,
      grams: dose.grams,
    })),
    ...(state.proteinDoses === undefined
      ? {}
      : {
          proteinDoses: state.proteinDoses.map((dose) => ({
            dateKey: dose.dateKey,
            grams: dose.grams,
          })),
        }),
  };
}

function assertTrackerState(state: TrackerState): void {
  if (!isValidTrackerState(state)) {
    throw new TypeError("Invalid tracker state");
  }
}

export function addDose(state: TrackerState, input: DoseInput): TrackerState {
  assertTrackerState(state);

  if (!input || typeof input !== "object" || input.unit !== "g") {
    throw new TypeError('Creatine doses must use the unit "g"');
  }
  if (!isDateKey(input.dateKey)) {
    throw new RangeError(`Invalid date key: ${String(input.dateKey)}`);
  }
  if (
    !isFiniteNumber(input.amount) ||
    input.amount <= 0 ||
    input.amount > MAX_SINGLE_DOSE_G
  ) {
    throw new RangeError(
      `Dose must be between 0 and ${MAX_SINGLE_DOSE_G} grams`,
    );
  }

  const existing = state.doses.find((dose) => dose.dateKey === input.dateKey);
  if (!existing && state.doses.length >= 5_000) {
    throw new RangeError(
      "The journal has reached its 5,000-day limit. Export a backup before removing older entries.",
    );
  }
  const rawCombinedGrams = (existing?.grams ?? 0) + input.amount;
  if (rawCombinedGrams > MAX_SINGLE_DOSE_G + MODEL_EPSILON) {
    throw new RangeError(
      `Daily logged dose cannot exceed ${MAX_SINGLE_DOSE_G} grams`,
    );
  }
  const combinedGrams = Math.min(rawCombinedGrams, MAX_SINGLE_DOSE_G);

  const doses = existing
    ? state.doses.map((dose) =>
        dose.dateKey === input.dateKey
          ? { ...dose, grams: combinedGrams }
          : dose,
      )
    : [...state.doses, { dateKey: input.dateKey, grams: input.amount }];

  return {
    ...state,
    profile: cloneProfile(state.profile),
    doses: doses.sort((left, right) =>
      left.dateKey.localeCompare(right.dateKey),
    ),
  };
}

export function logDoseG(
  state: TrackerState,
  grams: number,
  dateKey: string,
): TrackerState {
  return addDose(state, { amount: grams, dateKey, unit: "g" });
}

export function replaceDoseG(
  state: TrackerState,
  grams: number,
  dateKey: string,
): TrackerState {
  assertTrackerState(state);
  if (
    !isDateKey(dateKey) ||
    !state.doses.some((dose) => dose.dateKey === dateKey)
  ) {
    throw new RangeError(
      "This entry is no longer in the journal. Reopen it to make a change.",
    );
  }
  if (!isFiniteNumber(grams) || grams <= 0 || grams > MAX_SINGLE_DOSE_G) {
    throw new RangeError(
      `Daily total must be above 0 and no more than ${MAX_SINGLE_DOSE_G} grams`,
    );
  }
  return {
    ...state,
    doses: state.doses.map((dose) =>
      dose.dateKey === dateKey ? { dateKey, grams } : { ...dose },
    ),
  };
}

export function getDoseForDate(state: TrackerState, dateKey: string): number {
  assertTrackerState(state);
  if (!isDateKey(dateKey))
    throw new RangeError(`Invalid date key: ${String(dateKey)}`);

  return state.doses.reduce(
    (total, dose) => total + (dose.dateKey === dateKey ? dose.grams : 0),
    0,
  );
}

function clamp01(value: number): number {
  if (value >= 1 - MODEL_EPSILON) return 1;
  if (value <= MODEL_EPSILON) return 0;
  return Math.min(1, Math.max(0, value));
}

function loadingReferenceGPerDay(profile: Profile): number {
  return CREATINE_MODEL.loadingGPerKgPerDay * profile.weightKg;
}

function fillGainForDose(doseG: number, profile: Profile): number {
  if (doseG + MODEL_EPSILON < CREATINE_MODEL.routineMinimumGPerDay) return 0;

  const routineGain = 1 / CREATINE_MODEL.routineFillDays;
  if (doseG <= CREATINE_MODEL.routineReferenceGPerDay + MODEL_EPSILON)
    return routineGain;

  const loadingDoseG = loadingReferenceGPerDay(profile);
  const loadingGain = 1 / CREATINE_MODEL.loadingFillDays;
  if (loadingDoseG <= CREATINE_MODEL.routineReferenceGPerDay)
    return loadingGain;

  const interpolation = clamp01(
    (doseG - CREATINE_MODEL.routineReferenceGPerDay) /
      (loadingDoseG - CREATINE_MODEL.routineReferenceGPerDay),
  );
  return routineGain + interpolation * (loadingGain - routineGain);
}

function applyDailyDose(fill: number, doseG: number, profile: Profile): number {
  if (doseG + MODEL_EPSILON >= CREATINE_MODEL.routineMinimumGPerDay) {
    return clamp01(fill + fillGainForDose(doseG, profile));
  }

  if (doseG + MODEL_EPSILON >= CREATINE_MODEL.maintenanceReferenceGPerDay)
    return fill;

  const missedMaintenanceFraction =
    (CREATINE_MODEL.maintenanceReferenceGPerDay - doseG) /
    CREATINE_MODEL.maintenanceReferenceGPerDay;
  return clamp01(fill - missedMaintenanceFraction / CREATINE_MODEL.washoutDays);
}

function dailyTotals(state: TrackerState): Map<string, number> {
  const totals = new Map<string, number>();
  for (const dose of state.doses) {
    totals.set(dose.dateKey, (totals.get(dose.dateKey) ?? 0) + dose.grams);
  }
  return totals;
}

function calculateFillFraction(
  state: TrackerState,
  currentDateKey: string,
  currentDoseOverride?: number,
): number {
  const totals = dailyTotals(state);
  const completedDates = [...totals.keys()]
    .filter((dateKey) => dateKey < currentDateKey)
    .sort((left, right) => left.localeCompare(right));

  let fill = 0;
  let previousDate: string | undefined;

  for (const dateKey of completedDates) {
    if (previousDate) {
      const missedDays = Math.max(0, daysBetween(previousDate, dateKey) - 1);
      fill = clamp01(fill - missedDays / CREATINE_MODEL.washoutDays);
    }

    fill = applyDailyDose(fill, totals.get(dateKey) ?? 0, state.profile);
    previousDate = dateKey;
  }

  if (previousDate) {
    // The current calendar day is still available for a maintenance dose, so
    // only blank days that have fully ended contribute to washout.
    const missedDays = Math.max(
      0,
      daysBetween(previousDate, currentDateKey) - 1,
    );
    fill = clamp01(fill - missedDays / CREATINE_MODEL.washoutDays);
  }

  const currentDoseG = currentDoseOverride ?? totals.get(currentDateKey) ?? 0;
  if (
    currentDoseG + MODEL_EPSILON >=
    CREATINE_MODEL.maintenanceReferenceGPerDay
  ) {
    fill = applyDailyDose(fill, currentDoseG, state.profile);
  }

  return fill;
}

function routineDaysNeeded(fill: number): number {
  const rawDays = (1 - clamp01(fill)) * CREATINE_MODEL.routineFillDays;
  return Math.max(0, Math.ceil(rawDays - MODEL_EPSILON));
}

export function deriveCreatineEstimate(
  state: TrackerState,
  now = new Date(),
): CreatineEstimate {
  assertTrackerState(state);
  const todayKey = toDateKey(now, state.profile.timezone);
  const todayDoseG = getDoseForDate(state, todayKey);
  const gap = state.profile.dailyTargetG - todayDoseG;
  const remainingTodayG = gap > MODEL_EPSILON ? gap : 0;
  const fillFraction = calculateFillFraction(state, todayKey);

  const referenceScalePercent =
    CREATINE_MODEL.centralBaselineSaturationPercent +
    (100 - CREATINE_MODEL.centralBaselineSaturationPercent) * fillFraction;
  const referenceConcentrationMmolPerKgDry =
    CREATINE_MODEL.baselineConcentrationMmolPerKgDry +
    (CREATINE_MODEL.upperConcentrationMmolPerKgDry -
      CREATINE_MODEL.baselineConcentrationMmolPerKgDry) *
      fillFraction;
  const referenceMusclePoolBaselineG =
    state.profile.skeletalMuscleMassKg === undefined
      ? undefined
      : state.profile.skeletalMuscleMassKg *
        CREATINE_MODEL.baselineCreatineGPerKgWetSkeletalMuscle;
  const referenceMusclePoolCurrentG =
    referenceMusclePoolBaselineG === undefined
      ? undefined
      : referenceMusclePoolBaselineG *
        (referenceConcentrationMmolPerKgDry /
          CREATINE_MODEL.baselineConcentrationMmolPerKgDry);
  const referenceMusclePoolUpperG =
    referenceMusclePoolBaselineG === undefined
      ? undefined
      : referenceMusclePoolBaselineG *
        (CREATINE_MODEL.upperConcentrationMmolPerKgDry /
          CREATINE_MODEL.baselineConcentrationMmolPerKgDry);

  let plannedDays = 0;
  let plannedGrams = 0;
  let fillAfterTodaysPlan = fillFraction;

  if (remainingTodayG > 0) {
    // Projections do not create entries or consume the journal's capacity.
    const candidateFill = calculateFillFraction(
      state,
      todayKey,
      todayDoseG + remainingTodayG,
    );

    // Keep adherence (remainingTodayG) separate from modeled saturation work:
    // extra grams that do not advance this estimate are not part of its plan.
    if (candidateFill > fillFraction + MODEL_EPSILON) {
      fillAfterTodaysPlan = candidateFill;
      plannedDays = 1;
      plannedGrams = remainingTodayG;
    }
  }

  const fullFutureDays = routineDaysNeeded(fillAfterTodaysPlan);
  plannedDays += fullFutureDays;
  plannedGrams += fullFutureDays * state.profile.dailyTargetG;

  const loadingDailyG = loadingReferenceGPerDay(state.profile);
  const loadingTotalG = loadingDailyG * CREATINE_MODEL.loadingReferenceDays;

  return {
    todayKey,
    todayDoseG,
    remainingTodayG,
    fillFraction,
    referenceScalePercent,
    referenceConcentrationMmolPerKgDry,
    referenceConcentrationRemainingMmolPerKgDry:
      CREATINE_MODEL.upperConcentrationMmolPerKgDry -
      referenceConcentrationMmolPerKgDry,
    referenceMusclePoolBaselineG,
    referenceMusclePoolCurrentG,
    referenceMusclePoolUpperG,
    referenceMusclePoolGapG:
      referenceMusclePoolCurrentG === undefined ||
      referenceMusclePoolUpperG === undefined
        ? undefined
        : referenceMusclePoolUpperG - referenceMusclePoolCurrentG,
    loadingReferenceGPerDay: loadingDailyG,
    loadingReferenceTotalG: loadingTotalG,
    loadingReferencePlannedIntakeRemainingG: loadingTotalG * (1 - fillFraction),
    routineDoseG: state.profile.dailyTargetG,
    routineDaysRemaining: plannedDays,
    routinePlannedIntakeRemainingG: plannedGrams,
    projectedTargetDate: shiftDateKey(todayKey, fullFutureDays),
    washoutEstimateDays: CREATINE_MODEL.washoutDays,
    washoutRangeDays: CREATINE_MODEL.washoutRangeDays,
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}
