import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  useEffect,
  type CSSProperties,
} from "react";
import {
  deriveCreatineEstimate,
  formatDateKey,
  isDateKey,
  logDoseG,
  reconcileDoseDateAfterRollover,
  replaceDoseG,
  shiftDateKey,
  type TrackerState,
} from "./domain/creatine";
import { useTracker } from "./hooks/useTracker";
import { useLiveNow, useReducedMotion } from "./hooks/usePreferences";
import { CoreMark, Icon } from "./components/Icon";
import { ProfileForm } from "./components/ProfileForm";
import { Modal } from "./components/Modal";
import { DataTools } from "./components/DataTools";
import { mergeBackup, createBackup, downloadText } from "./storage/backup";
import { useNavigation, type View } from "./hooks/useNavigation";
import { usePwa } from "./hooks/usePwa";
import { InstallCard } from "./components/InstallCard";
import { SceneBoundary } from "./components/SceneBoundary";
import { logProteinG } from "./domain/protein";
import { ProteinCard } from "./components/ProteinCard";
import { JournalCalendar } from "./components/JournalCalendar";
import { formatQuantity } from "./domain/format";
import { ProteinSettings } from "./components/ProteinSettings";
type LogKind = "creatine" | "protein";
const CreatineScene = lazy(() =>
  import("./components/CreatineScene").then((module) => ({
    default: module.CreatineScene,
  })),
);
const navigation = [
  { id: "today", name: "Today" },
  { id: "history", name: "Journal" },
  { id: "guide", name: "Guide" },
  { id: "settings", name: "Settings" },
] as const;
const number = formatQuantity;
function dayLabel(
  key: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
  },
) {
  return new Intl.DateTimeFormat("en-GB", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${key}T12:00:00Z`));
}
function Week({
  tracker,
  todayKey,
  onSelect,
  kind = "creatine",
}: {
  tracker: TrackerState;
  todayKey: string;
  onSelect: (date: string, grams?: number) => void;
  kind?: LogKind;
}) {
  const totals = new Map(
    (kind === "protein" ? (tracker.proteinDoses ?? []) : tracker.doses).map(
      (dose) => [dose.dateKey, dose.grams],
    ),
  );
  const days = Array.from({ length: 7 }, (_, index) =>
    shiftDateKey(todayKey, index - 6),
  );
  const logged = days.filter((key) => (totals.get(key) ?? 0) > 0).length;
  return (
    <section className="week-section" aria-labelledby="week-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Consistency</p>
          <h2 id="week-title">Your last seven days</h2>
        </div>
        <span className="quiet">{logged} of 7 logged</span>
      </div>
      <div className="week-grid">
        {days.map((key) => {
          const grams = totals.get(key) ?? 0;
          return (
            <button
              type="button"
              className={`week-day ${grams > 0 ? "is-logged" : ""} ${key === todayKey ? "is-today" : ""}`}
              key={key}
              onClick={() => onSelect(key, totals.get(key))}
              aria-current={key === todayKey ? "date" : undefined}
              aria-label={`${dayLabel(key)}: ${grams > 0 ? `${number(grams)} grams ${kind}. Edit total.` : `No ${kind} entry recorded. Add an entry.`}`}
            >
              <span className="day-name">
                {dayLabel(key, { weekday: "short" })}
              </span>
              <span className="day-circle">
                <span>{dayLabel(key, { day: "numeric" })}</span>
                {grams > 0 && <Icon name="check" size={10} />}
              </span>
              <span className="day-amount">
                {grams > 0 ? `${number(grams)} g` : "—"}
              </span>
            </button>
          );
        })}
      </div>
      <p className="week-caption">
        {kind === "protein"
          ? "Tap a day to add or edit its protein record."
          : "Tap a day to add or edit its record. Muscle stores change gradually."}
      </p>
    </section>
  );
}
function Guide({ tracker }: { tracker: TrackerState }) {
  return (
    <div className="guide-layout">
      <article className="paper guide-intro">
        <p className="eyebrow">The essentials</p>
        <h2>
          Small daily doses.
          <br />
          Gradual muscle stores.
        </h2>
        <p>
          Creatine helps recycle ATP, the energy used during short, intense
          efforts. Taking it consistently can raise the creatine stored in
          muscle over time.
        </p>
        <div className="guide-fact">
          <strong>3–5 g</strong>
          <span>
            Common daily adult routine
            <br />
            Creatine monohydrate
          </span>
        </div>
        <p>
          Loading is optional. A daily routine without loading takes about four
          weeks to raise stores to a similar level.
        </p>
        <a
          className="text-link"
          href="https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/"
          target="_blank"
          rel="noreferrer"
        >
          Read the NIH evidence
          <Icon name="arrow" size={16} />
        </a>
      </article>
      <div className="guide-details">
        <details className="paper disclosure" open>
          <summary>How the estimate works</summary>
          <div>
            <p>
              Core estimates progress from your dated intake, using study
              protocols as anchors. It starts at a population reference of 120
              mmol/kg dry muscle and models an increase toward 160.
            </p>
            <p>
              The progress percentage describes only that modeled increase. Your
              actual stores, absorption, diet and response are unknown. This is
              an educational estimate, not a tissue measurement.
            </p>
            <p>
              Daily totals of 3–5 g add one routine step, calibrated to 28 days.
              Higher totals interpolate toward a six-day loading reference.
              These daily steps are model assumptions, not validated absorption
              kinetics.
            </p>
          </div>
        </details>
        <details className="paper disclosure">
          <summary>Loading is optional</summary>
          <div>
            <p>
              A common study protocol uses about 20 g/day for 5–7 days, divided
              into smaller doses, then 3–5 g/day. A weight-based reference is
              0.3 g/kg/day.
            </p>
            <p>
              At the current {number(tracker.profile.weightKg)} kg profile, that
              reference is {number(tracker.profile.weightKg * 0.3)} g/day. It is
              context, not an individualized instruction. Core caps modeled
              daily gains at the loading anchor.
            </p>
            <a
              href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/performance-supplements2/creatine/how-and-when-do-i-use-it"
              target="_blank"
              rel="noreferrer"
            >
              Australian Institute of Sport ↗
            </a>
          </div>
        </details>
        <details className="paper disclosure">
          <summary>What happens if I miss a day?</summary>
          <div>
            <p>
              Muscle stores usually return toward baseline over about 4–6 weeks
              after supplementation stops. One missed day does not empty them.
            </p>
            <p>
              Core uses a simple 35-day linear washout for completed days.
              Evidence does not establish the precise loss after one or two
              missed days. The model’s 2 g maintenance anchor comes from one
              small study; common public guidance uses 3–5 g/day.
            </p>
            <a
              href="https://doi.org/10.1186/s12970-017-0173-z"
              target="_blank"
              rel="noreferrer"
            >
              ISSN position stand ↗
            </a>
            <a
              href="https://doi.org/10.1152/jappl.1996.81.1.232"
              target="_blank"
              rel="noreferrer"
            >
              Hultman et al., 1996 ↗
            </a>
          </div>
        </details>
        {tracker.profile.skeletalMuscleMassKg !== undefined && (
          <details className="paper disclosure">
            <summary>Your muscle-scale reference</summary>
            <div>
              <p>
                With {number(tracker.profile.skeletalMuscleMassKg)} kg of
                skeletal muscle, a population assumption of 4.3 g of creatine
                per kg of wet muscle gives roughly{" "}
                {Math.round((tracker.profile.skeletalMuscleMassKg * 4.3) / 5) *
                  5}{" "}
                g as a scale illustration.
              </p>
              <p>
                That assumption varies by muscle, diet, age and activity. It
                cannot establish your retained creatine. This optional input
                does not change the buildup calculation.
              </p>
              <a
                href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9745476/"
                target="_blank"
                rel="noreferrer"
              >
                Muscle-creatine concentration review ↗
              </a>
            </div>
          </details>
        )}
        {(tracker.profile.protein?.enabled ||
          Boolean(tracker.proteinDoses?.length)) && (
          <details className="paper disclosure">
            <summary>Protein in your routine</summary>
            <div>
              <p>
                Protein helps build and repair tissue. Common guidance for
                healthy athletes is about 1.2–2.0 g/kg/day from food and
                supplements together. Individual needs vary.
              </p>
              <p>
                At the current {number(tracker.profile.weightKg)} kg profile,
                that range is {number(tracker.profile.weightKg * 1.2)}–
                {number(tracker.profile.weightKg * 2)} g/day. Your Core goal is
                chosen manually; the initial 120 g is an example.
              </p>
              <p>
                Record known protein content from nutrition labels or measured
                portions. Protein entries do not change the creatine estimate.
              </p>
              <a
                href="https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/#protein"
                target="_blank"
                rel="noreferrer"
              >
                NIH protein guidance ↗
              </a>
            </div>
          </details>
        )}
        <details className="paper disclosure">
          <summary>Who is this intended for?</summary>
          <div>
            <p>
              This tracker provides adult educational context. If you are under
              18, pregnant, managing a medical condition, or taking medication,
              discuss supplementation with a qualified clinician.
            </p>
            <p>
              Mention creatine supplementation when interpreting
              creatinine-based lab results. The app does not model kidney
              function, or make personal dosing or medical recommendations.
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}
export default function App() {
  const {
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
  } = useTracker();
  const now = useLiveNow();
  const reducedMotion = useReducedMotion();
  const estimate = useMemo(
    () => deriveCreatineEstimate(tracker, now),
    [tracker, now],
  );
  const { view, navigate: changeView } = useNavigation();
  const [logDate, setLogDate] = useState<string | null>(null);
  const [logKind, setLogKind] = useState<LogKind>("creatine");
  const [journalKind, setJournalKind] = useState<LogKind>("creatine");
  const [dateChosen, setDateChosen] = useState(false);
  const [editing, setEditing] = useState<{
    dateKey: string;
    before: number;
  } | null>(null);
  const [visibleEntries, setVisibleEntries] = useState(30);
  const previousToday = useRef(estimate.todayKey);
  const [amount, setAmount] = useState("5");
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<
    "amount" | "date" | "entry" | null
  >(null);
  const [message, setMessage] = useState("");
  const [profileDirty, setProfileDirty] = useState(false);
  const [backupDirty, setBackupDirty] = useState(false);
  const [proteinDirty, setProteinDirty] = useState(false);
  const [undo, setUndo] = useState<null | {
    dateKey: string;
    before: number;
    after: number;
    kind: LogKind;
  }>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const pwa = usePwa({
    canReload:
      !memoryDirty &&
      !saving &&
      !profileDirty &&
      !proteinDirty &&
      !backupDirty &&
      logDate === null,
  });
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );
  const progress = Math.round(estimate.fillFraction * 100);
  const saturated = estimate.fillFraction >= 1 - 1e-9;
  const complete = estimate.remainingTodayG === 0;
  const hasHistory = tracker.doses.some(
    (dose) => dose.dateKey <= estimate.todayKey,
  );
  useEffect(() => {
    const before = previousToday.current;
    setLogDate((current) =>
      current && isDateKey(current)
        ? reconcileDoseDateAfterRollover(
            current,
            before,
            estimate.todayKey,
            dateChosen,
          )
        : current,
    );
    previousToday.current = estimate.todayKey;
  }, [estimate.todayKey, dateChosen]);
  const proteinEnabled = tracker.profile.protein?.enabled ?? false;
  const proteinToday =
    tracker.proteinDoses?.find((dose) => dose.dateKey === estimate.todayKey)
      ?.grams ?? 0;
  const entries = [
    ...(journalKind === "protein"
      ? (tracker.proteinDoses ?? [])
      : tracker.doses),
  ].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  useEffect(() => {
    setLogDate(null);
    setEditing(null);
    setError("");
    setProfileDirty(false);
    setProteinDirty(false);
    setBackupDirty(false);
  }, [view]);
  function notify(text: string) {
    setMessage(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setMessage("");
      setUndo(null);
    }, 12_000);
  }
  function navigate(next: View) {
    changeView(next);
    window.scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(() =>
      mainRef.current?.focus({ preventScroll: true }),
    );
  }
  function openLog(date = estimate.todayKey, kind: LogKind = "creatine") {
    setLogKind(kind);
    setEditing(null);
    setLogDate(date);
    setDateChosen(date !== estimate.todayKey);
    setAmount(kind === "protein" ? "" : String(tracker.profile.dailyTargetG));
    setError("");
  }
  function openEdit(
    dateKey: string,
    grams: number,
    kind: LogKind = "creatine",
  ) {
    setLogKind(kind);
    setEditing({ dateKey, before: grams });
    setLogDate(dateKey);
    setDateChosen(true);
    setAmount(String(grams));
    setError("");
  }
  async function commitDose(
    grams: number,
    date: string,
    kind: LogKind = "creatine",
  ) {
    if (!isDateKey(date) || date > estimate.todayKey) {
      setError("Choose today or a past date.");
      setErrorField("date");
      document.getElementById("dose-date")?.focus();
      return false;
    }
    const maximum = kind === "protein" ? 500 : editing ? 100 : 50;
    if (!Number.isFinite(grams) || grams <= 0 || grams > maximum) {
      setError(`Enter an amount above 0 and no more than ${maximum} grams.`);
      setErrorField("amount");
      document.getElementById("dose-amount")?.focus();
      return false;
    }
    try {
      await update((state) => {
        const before =
          (kind === "protein" ? (state.proteinDoses ?? []) : state.doses).find(
            (dose) => dose.dateKey === date,
          )?.grams ?? 0;
        if (editing && (date !== editing.dateKey || before !== editing.before))
          throw new Error(
            "This entry changed while you were editing. Close and reopen it to review the latest total.",
          );
        if (!editing && before + grams > maximum + 1e-9)
          throw new Error(
            `This would exceed the ${maximum} g daily logging limit. Check the amount and date.`,
          );
        const next =
          kind === "protein"
            ? logProteinG(state, grams, date, Boolean(editing))
            : editing
              ? replaceDoseG(state, grams, date)
              : logDoseG(state, grams, date);
        setUndo({
          dateKey: date,
          before,
          after: (kind === "protein" ? next.proteinDoses! : next.doses).find(
            (dose) => dose.dateKey === date,
          )!.grams,
          kind,
        });
        return next;
      });
      setLogDate(null);
      setError("");
      notify(
        `${number(grams)} g${kind === "protein" ? " protein" : ""} ${editing ? "total saved" : "logged"} ${date === estimate.todayKey ? "today" : `for ${formatDateKey(date, "en-GB")}`}.`,
      );
      setEditing(null);
      return true;
    } catch (reason) {
      setErrorField("entry");
      setError(
        reason instanceof Error ? reason.message : "Could not log the dose.",
      );
      return false;
    }
  }
  async function remove(date: string, kind: LogKind = "creatine") {
    let removedEntry = false;
    try {
      await update((state) => {
        const key = kind === "protein" ? "proteinDoses" : "doses";
        const removed = (state[key] ?? []).find(
          (dose) => dose.dateKey === date,
        );
        if (!removed) return state;
        removedEntry = true;
        setUndo({ dateKey: date, before: removed.grams, after: 0, kind });
        return {
          ...state,
          [key]: (state[key] ?? []).filter((dose) => dose.dateKey !== date),
        };
      });
      notify(
        removedEntry
          ? "Entry removed. You can undo this."
          : "That entry has already been removed.",
      );
    } catch (reason) {
      notify(
        reason instanceof Error
          ? reason.message
          : "Could not remove this entry.",
      );
    }
  }
  async function undoChange() {
    if (!undo) return;
    let restored = false;
    try {
      await update((state) => {
        const key = undo.kind === "protein" ? "proteinDoses" : "doses";
        if (
          ((state[key] ?? []).find((dose) => dose.dateKey === undo.dateKey)
            ?.grams ?? 0) !== undo.after
        )
          return state;
        restored = true;
        return {
          ...state,
          [key]: [
            ...(state[key] ?? []).filter(
              (dose) => dose.dateKey !== undo.dateKey,
            ),
            ...(undo.before > 0
              ? [{ dateKey: undo.dateKey, grams: undo.before }]
              : []),
          ].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
        };
      });
    } catch (reason) {
      notify(
        reason instanceof Error
          ? reason.message
          : "Could not undo this change.",
      );
      return;
    }
    setUndo(null);
    notify(
      restored
        ? "Change undone."
        : "That entry has since changed. Review it in your journal.",
    );
  }
  const preview = useMemo(() => {
    if (logKind === "protein") return estimate;
    const grams = Number(amount);
    if (
      !logDate ||
      !isDateKey(logDate) ||
      logDate > estimate.todayKey ||
      grams <= 0 ||
      grams > (editing ? 100 : 50)
    )
      return estimate;
    try {
      return deriveCreatineEstimate(
        editing
          ? replaceDoseG(tracker, grams, logDate)
          : logDoseG(tracker, grams, logDate),
        now,
      );
    } catch {
      return estimate;
    }
  }, [amount, logDate, tracker, now, estimate, editing, logKind]);
  return (
    <div
      className="app-shell"
      onKeyDownCapture={(event) => {
        // Holding Enter or Space should not repeatedly record or remove entries.
        if (
          event.repeat &&
          (event.key === "Enter" ||
            (event.key === " " && event.target instanceof HTMLButtonElement))
        )
          event.preventDefault();
      }}
    >
      <a
        href="#main"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="app-header">
        <button
          className="brand"
          onClick={() => navigate("today")}
          aria-label="Core home"
        >
          <CoreMark />
          <span>
            core<span className="brand-subtitle">creatine, consistently</span>
          </span>
        </button>
        <nav className="desktop-nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-current={view === item.id ? "page" : undefined}
              onClick={() => navigate(item.id)}
            >
              {item.name}
            </button>
          ))}
        </nav>
        <button
          className="profile-button"
          type="button"
          onClick={() => navigate("settings")}
          aria-label="Open profile settings"
        >
          {number(tracker.profile.dailyTargetG)}
          <small>g / day</small>
        </button>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1}>
        {pwa.offline && (
          <p className="offline-notice" role="status">
            {storageStatus === "saved"
              ? "You’re offline. Your entries still save on this device."
              : "You’re offline. Export a backup to keep temporary entries."}
          </p>
        )}
        {pwa.needRefresh && (
          <div className="update-notice" role="status">
            <div>
              <strong>
                {pwa.reloadRequired
                  ? "A new version is ready to reload."
                  : "A new version of Core is available."}
              </strong>
              <p>
                {memoryDirty
                  ? "Save your temporary tracker before updating."
                  : profileDirty ||
                      proteinDirty ||
                      backupDirty ||
                      logDate !== null
                    ? "Save or close your unfinished edits before updating."
                    : "Your saved journal will be kept when you update."}
              </p>
            </div>
            <button
              className="button primary small"
              disabled={
                pwa.updating ||
                memoryDirty ||
                saving ||
                profileDirty ||
                proteinDirty ||
                backupDirty ||
                logDate !== null
              }
              onClick={() => void pwa.update()}
            >
              {pwa.updating ? "Updating…" : "Update app"}
            </button>
            {pwa.updateError && (
              <p className="form-error" role="alert">
                {pwa.updateError}
              </p>
            )}
            <button
              className="text-button"
              disabled={pwa.updating}
              onClick={pwa.postpone}
            >
              Later
            </button>
          </div>
        )}
        {storageStatus !== "saved" && (
          <div className="storage-notice" role="alert">
            <div>
              <strong>
                {storageStatus === "recovery-needed"
                  ? "Your saved data needs attention."
                  : externalSavedChange
                    ? "Saved history changed in another tab."
                    : "Your changes are temporary."}
              </strong>
              <p>
                {storageStatus === "recovery-needed"
                  ? "Your existing browser data is preserved. Changes will stay in this tab until you recover storage."
                  : externalSavedChange
                    ? "Your temporary tracker is kept here. Download a backup before loading saved history."
                    : "Browser storage is unavailable. Export your history before closing this tab."}
              </p>
            </div>
            <div className="storage-actions">
              <button
                className="button secondary small"
                type="button"
                onClick={() => {
                  try {
                    downloadTemporary();
                    notify("Temporary-backup download started.");
                  } catch (reason) {
                    notify(
                      reason instanceof Error
                        ? reason.message
                        : "Could not download this backup.",
                    );
                  }
                }}
              >
                Download temporary backup <Icon name="download" size={16} />
              </button>
              {storageStatus === "recovery-needed" && (
                <>
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => {
                      try {
                        downloadOriginal();
                        notify("Original-data download started.");
                      } catch (reason) {
                        notify(
                          reason instanceof Error
                            ? reason.message
                            : "Could not download original data.",
                        );
                      }
                    }}
                  >
                    Download original data
                  </button>
                  <button
                    className="text-button"
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      const result = await recoverStorage();
                      if (result) notify(result);
                    }}
                  >
                    Recover storage
                  </button>
                </>
              )}
              {externalSavedChange && storageStatus !== "recovery-needed" && (
                <button
                  className="text-button"
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    const result = await loadSavedHistory();
                    if (result) notify(result);
                  }}
                >
                  Load saved history
                </button>
              )}
            </div>
          </div>
        )}
        <div className="page-heading">
          <p className="eyebrow">
            {view === "today"
              ? dayLabel(estimate.todayKey)
              : view === "history"
                ? "Your routine, recorded"
                : view === "guide"
                  ? "Grounded in evidence"
                  : "Make it yours"}
          </p>
          <h1>
            {view === "today"
              ? "Your daily routine."
              : view === "history"
                ? "The journal."
                : view === "guide"
                  ? proteinEnabled
                    ? "Understand your routine."
                    : "Understand creatine."
                  : "Your preferences."}
          </h1>
          <p>
            {view === "today"
              ? proteinEnabled
                ? "A simple record of creatine and protein."
                : "A simple record of your daily creatine."
              : view === "history"
                ? "A simple record of what you actually take."
                : view === "guide"
                  ? "The evidence behind your routine and its estimates."
                  : "Set your routine and keep your data close."}
          </p>
        </div>
        {view === "today" && (
          <>
            <div className="today-layout">
              <div className="daily-stack">
                <section
                  className={`paper daily-card ${complete ? "is-complete" : ""}`}
                  aria-labelledby="daily-title"
                >
                  <div className="card-top">
                    <h2 id="daily-title">Daily creatine</h2>
                    <span className="quiet">Monohydrate</span>
                  </div>
                  <div className="daily-reading">
                    <div>
                      <strong
                        data-long={number(estimate.todayDoseG).length >= 3}
                      >
                        {number(estimate.todayDoseG)}
                      </strong>
                      <span> / {number(tracker.profile.dailyTargetG)} g</span>
                      <p>
                        {complete
                          ? "Your routine is logged."
                          : estimate.todayDoseG > 0
                            ? `${number(estimate.remainingTodayG)} g left in your daily goal`
                            : "No creatine logged yet."}
                      </p>
                    </div>
                    <svg
                      className="daily-ring"
                      viewBox="0 0 64 64"
                      role="img"
                      aria-label={`${number(estimate.todayDoseG)} of ${number(tracker.profile.dailyTargetG)} grams logged`}
                    >
                      <circle className="ring-track" cx="32" cy="32" r="27" />
                      <circle
                        className="ring-fill"
                        cx="32"
                        cy="32"
                        r="27"
                        style={
                          {
                            "--ring-progress": Math.min(
                              1,
                              estimate.todayDoseG /
                                tracker.profile.dailyTargetG,
                            ),
                          } as CSSProperties
                        }
                      />
                      {complete && <path d="m21 32 7 7 15-16" />}
                    </svg>
                  </div>
                  <button
                    type="button"
                    className={`button ${complete ? "secondary" : "primary"} log-primary`}
                    disabled={saving}
                    onClick={() => {
                      if (complete)
                        openEdit(estimate.todayKey, estimate.todayDoseG);
                      else
                        commitDose(estimate.remainingTodayG, estimate.todayKey);
                    }}
                  >
                    {complete
                      ? "Edit today’s total"
                      : `Log ${number(estimate.remainingTodayG)} g`}
                    <Icon name={complete ? "edit" : "arrow"} />
                  </button>
                  <button
                    type="button"
                    className="text-button custom-dose"
                    onClick={() => openLog()}
                  >
                    Other amount or date
                  </button>
                  {error && !logDate && (
                    <p role="alert" className="form-error">
                      {error}
                    </p>
                  )}
                </section>
                {proteinEnabled && (
                  <ProteinCard
                    total={proteinToday}
                    goal={tracker.profile.protein!.dailyTargetG}
                    onLog={() => openLog(estimate.todayKey, "protein")}
                  />
                )}
              </div>
              <section className="anatomy-card" aria-labelledby="anatomy-title">
                <div className="anatomy-heading">
                  <div>
                    <p className="eyebrow">Beneath the surface</p>
                    <h2 id="anatomy-title">Inside the muscle.</h2>
                  </div>
                  <button
                    className="icon-button"
                    onClick={() => navigate("guide")}
                    aria-label="About the muscle model"
                  >
                    <Icon name="guide" />
                  </button>
                </div>
                <div className="scene-slot">
                  <SceneBoundary>
                    <Suspense
                      fallback={
                        <div className="model-loading">
                          <CoreMark />
                          <span>Preparing your muscle view</span>
                        </div>
                      }
                    >
                      <CreatineScene reducedMotion={reducedMotion} />
                    </Suspense>
                  </SceneBoundary>
                </div>
                <div className="anatomy-caption">
                  <span>Schematic anatomy · not to scale</span>
                  <span>Drag to explore</span>
                </div>
                <div className="model-progress">
                  <div>
                    <span className="eyebrow">Estimated buildup</span>
                    <strong>
                      {hasHistory ? `~${progress}` : "—"}
                      {hasHistory && <small>%</small>}
                    </strong>
                  </div>
                  <div className="model-progress-context">
                    <span>
                      {!hasHistory
                        ? "Your first creatine entry starts the estimate"
                        : saturated
                          ? "Maintenance phase"
                          : `~${estimate.routineDaysRemaining} more routine days`}
                    </span>
                    <p>
                      {!hasHistory
                        ? "Starting muscle stores are unknown."
                        : saturated
                          ? "Keep your chosen routine."
                          : `With your ${number(tracker.profile.dailyTargetG)} g daily routine.`}
                    </p>
                  </div>
                </div>
                <div
                  className="buildup-track"
                  role={hasHistory ? "progressbar" : undefined}
                  aria-label="Estimated protocol buildup, not measured saturation"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={hasHistory ? progress : undefined}
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
                <p className="model-caption">
                  A protocol estimate of added stores. Your actual muscle levels
                  aren’t measured.
                </p>
              </section>
            </div>
            <Week
              tracker={tracker}
              todayKey={estimate.todayKey}
              onSelect={(date, grams) =>
                grams === undefined ? openLog(date) : openEdit(date, grams)
              }
            />
            <button className="guide-teaser" onClick={() => navigate("guide")}>
              <div className="teaser-icon">
                <Icon name="guide" size={24} />
              </div>
              <span>
                <strong>Consistency matters more than timing.</strong>
                <small>Understand your routine in the guide.</small>
              </span>
              <Icon name="arrow" />
            </button>
          </>
        )}
        {view === "history" && (
          <>
            {(proteinEnabled || Boolean(tracker.proteinDoses?.length)) && (
              <div
                className="journal-tabs"
                role="group"
                aria-label="Journal category"
              >
                {(["creatine", "protein"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={journalKind === kind}
                    onClick={() => {
                      setJournalKind(kind);
                      setVisibleEntries(30);
                    }}
                  >
                    {kind === "protein" ? "Protein" : "Creatine"}
                  </button>
                ))}
              </div>
            )}
            <div className="journal-layout">
              <JournalCalendar
                entries={entries}
                todayKey={estimate.todayKey}
                kind={journalKind}
                onSelect={(date, grams) =>
                  grams === undefined
                    ? openLog(date, journalKind)
                    : openEdit(date, grams, journalKind)
                }
              />
              <section className="paper journal">
                <div className="section-heading">
                  <h2>
                    {journalKind === "protein"
                      ? "Protein entries"
                      : "All entries"}
                  </h2>
                  <button
                    className="button secondary small"
                    onClick={() => openLog(estimate.todayKey, journalKind)}
                  >
                    <Icon name="plus" size={16} />
                    Add entry
                  </button>
                </div>
                {entries.some((entry) => entry.dateKey > estimate.todayKey) && (
                  <p className="journal-future-note">
                    Future dated records are kept here and excluded from current
                    estimates.
                  </p>
                )}
                {entries.length === 0 ? (
                  <div className="empty-state">
                    <Icon name="history" size={32} />
                    <h3>
                      {journalKind === "protein"
                        ? "Your protein log starts here."
                        : "Your routine starts here."}
                    </h3>
                    <p>
                      {journalKind === "protein"
                        ? "Record a known protein amount to begin."
                        : "Log your first dose to begin your journal."}
                    </p>
                    <button
                      className="text-button"
                      onClick={() => openLog(estimate.todayKey, journalKind)}
                    >
                      Add your first entry
                      <Icon name="arrow" size={16} />
                    </button>
                  </div>
                ) : (
                  <ul className="journal-list">
                    {entries.slice(0, visibleEntries).map((dose) => (
                      <li key={dose.dateKey}>
                        <div className="journal-date">
                          <span>
                            {dayLabel(dose.dateKey, { day: "numeric" })}
                          </span>
                          <small>
                            {dayLabel(dose.dateKey, { month: "short" })}
                          </small>
                        </div>
                        <div>
                          <strong>
                            {dose.dateKey === estimate.todayKey
                              ? "Today"
                              : dayLabel(dose.dateKey, { weekday: "long" })}
                          </strong>
                          <span>{formatDateKey(dose.dateKey, "en-GB")}</span>
                        </div>
                        <span className="journal-amount">
                          {number(dose.grams)}
                          <small> g</small>
                        </span>
                        <button
                          className="icon-button"
                          type="button"
                          onClick={() =>
                            openEdit(dose.dateKey, dose.grams, journalKind)
                          }
                          aria-label={`Edit total on ${formatDateKey(dose.dateKey, "en-GB")}`}
                        >
                          <Icon name="edit" size={16} />
                        </button>
                        <button
                          className="icon-button remove-button"
                          onClick={() => remove(dose.dateKey, journalKind)}
                          disabled={saving}
                          aria-label={`Remove ${number(dose.grams)} g on ${formatDateKey(dose.dateKey, "en-GB")}`}
                        >
                          <Icon name="close" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {entries.length > visibleEntries && (
                  <button
                    className="button secondary show-more"
                    onClick={() => setVisibleEntries((count) => count + 30)}
                  >
                    Show more entries ({entries.length - visibleEntries}{" "}
                    remaining)
                  </button>
                )}
              </section>
            </div>
          </>
        )}
        {view === "guide" && <Guide tracker={tracker} />}
        {view === "settings" && (
          <>
            <div className="settings-layout">
              <div className="settings-main">
                <section className="paper settings-card">
                  <h2>Your routine</h2>
                  <ProfileForm
                    profile={tracker.profile}
                    onDirtyChange={setProfileDirty}
                    saving={saving}
                    onSave={async (profile) => {
                      await update((state) => ({
                        ...state,
                        profile: {
                          ...state.profile,
                          weightKg: profile.weightKg,
                          dailyTargetG: profile.dailyTargetG,
                          skeletalMuscleMassKg: profile.skeletalMuscleMassKg,
                          timezone: profile.timezone,
                        },
                      }));
                      notify("Preferences updated.");
                    }}
                  />
                </section>

                <ProteinSettings
                  profile={tracker.profile}
                  onDirtyChange={setProteinDirty}
                  saving={saving}
                  onToggle={async (enabled) => {
                    await update((state) => ({
                      ...state,
                      profile: {
                        ...state.profile,
                        protein: {
                          enabled,
                          dailyTargetG:
                            state.profile.protein?.dailyTargetG ?? 120,
                        },
                      },
                    }));
                    notify(
                      enabled
                        ? "Protein tracking enabled."
                        : "Protein tracking hidden.",
                    );
                  }}
                  onChange={async (protein) => {
                    await update((state) => ({
                      ...state,
                      profile: { ...state.profile, protein },
                    }));
                    notify("Protein preferences updated.");
                  }}
                />
                <DataTools
                  tracker={tracker}
                  todayKey={estimate.todayKey}
                  notify={notify}
                  saving={saving}
                  onDirtyChange={setBackupDirty}
                  onImport={async (incoming, mode) => {
                    await update((state) => {
                      const next =
                        mode === "merge"
                          ? mergeBackup(state, incoming)
                          : incoming;
                      downloadText(
                        createBackup(state),
                        `core-before-import-${estimate.todayKey}.json`,
                      );
                      return next;
                    });
                    setUndo(null);
                  }}
                />
                {import.meta.env.PROD && (
                  <InstallCard
                    pwa={pwa}
                    persistent={storageStatus === "saved"}
                  />
                )}
              </div>
              <aside className="paper privacy-card">
                <Icon name="settings" size={24} />
                <h2>Yours, on this device.</h2>
                <p>
                  No account. No analytics. Your profile and journal are saved
                  only in this browser.
                </p>
                <p>
                  Clearing site data or switching browsers will remove access to
                  this history. Storage is specific to this app’s address.
                </p>
                <span className="quiet">
                  Calendar: {tracker.profile.timezone}
                </span>
              </aside>
            </div>
          </>
        )}
        <footer className="app-footer">
          <span>Creatine Core</span>
          <span>
            Educational estimates ·{" "}
            {storageStatus === "saved"
              ? "Data stays in this browser"
              : "Temporary storage"}
          </span>
        </footer>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navigation.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-current={view === item.id ? "page" : undefined}
            onClick={() => navigate(item.id)}
          >
            <Icon name={item.id} size={21} />
            <span>{item.name}</span>
          </button>
        ))}
      </nav>
      {message && (
        <div className="toast" role="status">
          <Icon name="check" size={18} />
          <span>{message}</span>
          {undo && (
            <button
              type="button"
              onClick={() => void undoChange()}
              disabled={saving}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            className="toast-dismiss"
            aria-label="Dismiss notification"
            onClick={() => {
              setMessage("");
              setUndo(null);
            }}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {logDate !== null && (
        <Modal
          title={
            editing
              ? logKind === "protein"
                ? "Edit protein total"
                : "Edit daily total"
              : logKind === "protein"
                ? "Log protein"
                : "Log creatine"
          }
          onClose={() => {
            setLogDate(null);
            setError("");
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              // Read the actual form values as well as maintaining controlled
              // state: native date pickers and autofill can update before React.
              const values = new FormData(event.currentTarget);
              commitDose(
                Number(values.get("amount")),
                editing ? editing.dateKey : String(values.get("date") ?? ""),
                logKind,
              );
            }}
            noValidate
            aria-busy={saving}
          >
            <p className="modal-intro">
              {editing
                ? "Update the recorded total for this day. This replaces the previous amount."
                : logKind === "protein"
                  ? "Record known protein content from a label or measured portion. Daily entries are added together."
                  : "Record the grams of creatine monohydrate you took. Daily entries are added together."}
            </p>
            <label className="field-label" htmlFor="dose-amount">
              {logKind === "protein"
                ? "Protein amount in grams"
                : "Amount in grams"}
            </label>
            <div className="amount-input">
              <input
                id="dose-amount"
                name="amount"
                data-autofocus="true"
                autoFocus
                type="number"
                min="0"
                max={logKind === "protein" ? "500" : editing ? "100" : "50"}
                step="any"
                required
                disabled={saving}
                inputMode="decimal"
                value={amount}
                placeholder={logKind === "protein" ? "0" : undefined}
                onChange={(event) => {
                  setAmount(event.target.value);
                  if (errorField === "amount") {
                    setError("");
                    setErrorField(null);
                  }
                }}
                aria-invalid={
                  (Boolean(error) && errorField === "amount") || undefined
                }
                aria-describedby={`dose-footnote${error && errorField === "amount" ? " dose-form-error" : ""}`}
              />
              <span>g</span>
            </div>
            <div
              className="dose-presets"
              aria-label={
                logKind === "protein"
                  ? "Protein amount presets"
                  : "Creatine dose presets"
              }
            >
              {(logKind === "protein" ? [20, 30] : [3, 5]).map((grams) => (
                <button
                  type="button"
                  key={grams}
                  aria-pressed={Number(amount) === grams}
                  disabled={saving}
                  onClick={() => {
                    setAmount(String(grams));
                    if (errorField === "amount") {
                      setError("");
                      setErrorField(null);
                    }
                  }}
                >
                  {grams} g
                </button>
              ))}
            </div>
            <label className="field-label" htmlFor="dose-date">
              Date
            </label>
            <input
              className="date-input"
              id="dose-date"
              name="date"
              type="date"
              max={estimate.todayKey}
              required
              disabled={Boolean(editing) || saving}
              aria-invalid={
                (Boolean(error) && errorField === "date") || undefined
              }
              aria-describedby={`dose-date-help${error && errorField === "date" ? " dose-form-error" : ""}`}
              value={logDate}
              onChange={(event) => {
                setLogDate(event.target.value);
                setDateChosen(true);
                if (errorField === "date") {
                  setError("");
                  setErrorField(null);
                }
              }}
              onInput={(event) => {
                setLogDate(event.currentTarget.value);
                setDateChosen(true);
                if (errorField === "date") {
                  setError("");
                  setErrorField(null);
                }
              }}
            />
            <p className="date-help" id="dose-date-help">
              Calendar: {tracker.profile.timezone}
            </p>
            {logKind === "creatine" && Number(amount) >= 3 && (
              <div className="dose-preview">
                <span>Estimated buildup after this entry</span>
                <strong>~{Math.round(preview.fillFraction * 100)}%</strong>
              </div>
            )}
            {logKind === "creatine" &&
              (editing
                ? Number(amount)
                : Number(amount) +
                  (tracker.doses.find((dose) => dose.dateKey === logDate)
                    ?.grams ?? 0)) > estimate.loadingReferenceGPerDay && (
                <p className="caution">
                  Above the model’s loading reference. Added effect is capped;
                  check your amount.
                </p>
              )}
            {error && (
              <p className="form-error" role="alert" id="dose-form-error">
                {error}
              </p>
            )}
            <button className="button primary" type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save daily total" : "Save entry"}
              <Icon name="check" size={18} />
            </button>
            <p className="modal-footnote" id="dose-footnote">
              {logKind === "protein"
                ? "Protein content, not the weight of your food."
                : "An intake log, not a dose recommendation."}
            </p>
          </form>
        </Modal>
      )}
    </div>
  );
}
