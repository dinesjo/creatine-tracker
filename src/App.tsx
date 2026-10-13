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
import { mergeBackup } from "./storage/backup";
import { useNavigation, type View } from "./hooks/useNavigation";
import { usePwa } from "./hooks/usePwa";
import { InstallCard } from "./components/InstallCard";
import { SceneBoundary } from "./components/SceneBoundary";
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
const number = (value: number) =>
  new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 }).format(value);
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
}: {
  tracker: TrackerState;
  todayKey: string;
  onSelect: (date: string) => void;
}) {
  const totals = new Map(
    tracker.doses.map((dose) => [dose.dateKey, dose.grams]),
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
              onClick={() => onSelect(key)}
              aria-label={`${dayLabel(key)}: ${number(grams)} grams. Add a dose.`}
            >
              <span className="day-name">
                {dayLabel(key, { weekday: "short" })}
              </span>
              <span className="day-circle">
                {grams > 0 ? (
                  <Icon name="check" size={18} />
                ) : (
                  dayLabel(key, { day: "numeric" })
                )}
              </span>
              <span className="day-amount">
                {grams > 0 ? `${number(grams)} g` : "—"}
              </span>
            </button>
          );
        })}
      </div>
      <p className="week-caption">
        Tap a day to add an entry. A missed day doesn’t reset your progress.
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
  const pwa = usePwa();
  const { tracker, update, storageStatus, recoverStorage } = useTracker();
  const now = useLiveNow();
  const reducedMotion = useReducedMotion();
  const estimate = useMemo(
    () => deriveCreatineEstimate(tracker, now),
    [tracker, now],
  );
  const { view, navigate: changeView } = useNavigation();
  const [logDate, setLogDate] = useState<string | null>(null);
  const [dateChosen, setDateChosen] = useState(false);
  const [editing, setEditing] = useState<{
    dateKey: string;
    before: number;
  } | null>(null);
  const [visibleEntries, setVisibleEntries] = useState(30);
  const previousToday = useRef(estimate.todayKey);
  const [amount, setAmount] = useState("5");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [profileDirty, setProfileDirty] = useState(false);
  const [undo, setUndo] = useState<null | {
    dateKey: string;
    before: number;
    after: number;
  }>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mainRef = useRef<HTMLElement>(null);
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
  const entries = [...tracker.doses].sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey),
  );
  useEffect(() => {
    setLogDate(null);
    setEditing(null);
    setError("");
    setProfileDirty(false);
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
  function openLog(date = estimate.todayKey) {
    setEditing(null);
    setLogDate(date);
    setDateChosen(date !== estimate.todayKey);
    setAmount(String(tracker.profile.dailyTargetG));
    setError("");
  }
  function openEdit(dateKey: string, grams: number) {
    setEditing({ dateKey, before: grams });
    setLogDate(dateKey);
    setDateChosen(true);
    setAmount(String(grams));
    setError("");
  }
  function commitDose(grams: number, date: string) {
    if (!isDateKey(date) || date > estimate.todayKey) {
      setError("Choose today or a past date.");
      return false;
    }
    if (!Number.isFinite(grams) || grams <= 0 || grams > 50) {
      setError("Enter an amount above 0 and no more than 50 grams.");
      return false;
    }
    try {
      update((state) => {
        const before =
          state.doses.find((dose) => dose.dateKey === date)?.grams ?? 0;
        if (editing && (date !== editing.dateKey || before !== editing.before))
          throw new Error(
            "This entry changed while you were editing. Close and reopen it to review the latest total.",
          );
        if (!editing && before + grams > 50)
          throw new Error(
            "This would exceed the 50 g daily logging limit. Check the amount and date.",
          );
        const next = editing
          ? replaceDoseG(state, grams, date)
          : logDoseG(state, grams, date);
        setUndo({
          dateKey: date,
          before,
          after: editing ? grams : before + grams,
        });
        return next;
      });
      setLogDate(null);
      setError("");
      notify(
        `${number(grams)} g ${editing ? "total saved" : "logged"} ${date === estimate.todayKey ? "today" : `for ${formatDateKey(date, "en-GB")}`}.`,
      );
      setEditing(null);
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not log the dose.",
      );
      return false;
    }
  }
  function remove(date: string) {
    update((state) => {
      const removed = state.doses.find((dose) => dose.dateKey === date);
      if (!removed) return state;
      setUndo({ dateKey: date, before: removed.grams, after: 0 });
      return {
        ...state,
        doses: state.doses.filter((dose) => dose.dateKey !== date),
      };
    });
    notify("Entry removed. You can undo this.");
  }
  function undoChange() {
    if (!undo) return;
    let restored = false;
    update((state) => {
      if (
        (state.doses.find((dose) => dose.dateKey === undo.dateKey)?.grams ??
          0) !== undo.after
      )
        return state;
      restored = true;
      return {
        ...state,
        doses: [
          ...state.doses.filter((dose) => dose.dateKey !== undo.dateKey),
          ...(undo.before > 0
            ? [{ dateKey: undo.dateKey, grams: undo.before }]
            : []),
        ].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
      };
    });
    setUndo(null);
    notify(
      restored
        ? "Change undone."
        : "That entry has since changed. Review it in your journal.",
    );
  }
  const preview = useMemo(() => {
    const grams = Number(amount);
    if (
      !logDate ||
      !isDateKey(logDate) ||
      logDate > estimate.todayKey ||
      grams <= 0 ||
      grams > 50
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
  }, [amount, logDate, tracker, now, estimate, editing]);
  return (
    <div className="app-shell">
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
            You’re offline. Your entries still save on this device.
          </p>
        )}
        {pwa.needRefresh && (
          <div className="update-notice" role="status">
            <div>
              <strong>
                {pwa.reloadRequired
                  ? "Core was updated in another tab."
                  : "A new version of Core is available."}
              </strong>
              <p>
                {profileDirty || logDate !== null
                  ? "Save or close your unfinished edits before updating."
                  : "Your saved journal will be kept when you update."}
              </p>
            </div>
            <button
              className="button primary small"
              disabled={profileDirty || logDate !== null}
              onClick={() => void pwa.update()}
            >
              Update app
            </button>
            <button className="text-button" onClick={pwa.postpone}>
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
                  : "Your changes are temporary."}
              </strong>
              <p>
                {storageStatus === "recovery-needed"
                  ? "Your existing browser data is preserved. Changes will stay in this tab until you recover storage."
                  : "Browser storage is unavailable. Export your history before closing this tab."}
              </p>
            </div>
            {storageStatus === "recovery-needed" && (
              <button className="button secondary" onClick={recoverStorage}>
                Recover storage
              </button>
            )}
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
                  ? "Understand creatine."
                  : "Your preferences."}
          </h1>
          <p>
            {view === "today"
              ? "A simple record of your daily creatine."
              : view === "history"
                ? "A simple record of what you actually take."
                : view === "guide"
                  ? "The science behind your routine, without the guesswork."
                  : "Set your routine and keep your data close."}
          </p>
        </div>
        {view === "today" && (
          <>
            <div className="today-layout">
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
                    <strong data-long={number(estimate.todayDoseG).length >= 3}>
                      {number(estimate.todayDoseG)}
                    </strong>
                    <span> / {number(tracker.profile.dailyTargetG)} g</span>
                    <p>
                      {complete
                        ? "Your routine is logged."
                        : estimate.todayDoseG > 0
                          ? `${number(estimate.remainingTodayG)} g left in your daily goal`
                          : "Ready when you are."}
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
                            estimate.todayDoseG / tracker.profile.dailyTargetG,
                          ),
                        } as CSSProperties
                      }
                    />
                    {complete ? (
                      <path d="m21 32 7 7 15-16" />
                    ) : (
                      <path d="M32 24v16m-8-8h16" />
                    )}
                  </svg>
                </div>
                <button
                  type="button"
                  className={`button ${complete ? "secondary" : "primary"} log-primary`}
                  onClick={() => {
                    if (complete) openLog();
                    else
                      commitDose(estimate.remainingTodayG, estimate.todayKey);
                  }}
                >
                  {complete
                    ? "Add another dose"
                    : `Log ${number(estimate.remainingTodayG)} g`}
                  <Icon name={complete ? "plus" : "arrow"} />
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
                        ? "Your first entry starts the estimate"
                        : saturated
                          ? "Maintenance phase"
                          : `~${estimate.routineDaysRemaining} dose days to model ceiling`}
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
              onSelect={openLog}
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
            <Week
              tracker={tracker}
              todayKey={estimate.todayKey}
              onSelect={openLog}
            />
            <section className="paper journal">
              <div className="section-heading">
                <h2>All entries</h2>
                <button
                  className="button secondary small"
                  onClick={() => openLog()}
                >
                  <Icon name="plus" size={16} />
                  Add entry
                </button>
              </div>
              {entries.length === 0 ? (
                <div className="empty-state">
                  <Icon name="history" size={32} />
                  <h3>Your routine starts here.</h3>
                  <p>Log your first dose to begin your journal.</p>
                  <button className="text-button" onClick={() => openLog()}>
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
                        onClick={() => openEdit(dose.dateKey, dose.grams)}
                        aria-label={`Edit total on ${formatDateKey(dose.dateKey, "en-GB")}`}
                      >
                        <Icon name="settings" size={16} />
                      </button>
                      <button
                        className="icon-button remove-button"
                        onClick={() => remove(dose.dateKey)}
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
          </>
        )}
        {view === "guide" && <Guide tracker={tracker} />}
        {view === "settings" && (
          <>
            <div className="settings-layout">
              <section className="paper settings-card">
                <h2>Your routine</h2>
                <ProfileForm
                  profile={tracker.profile}
                  onDirtyChange={setProfileDirty}
                  onSave={(profile) => {
                    update((state) => ({ ...state, profile }));
                    notify("Preferences saved.");
                  }}
                />
              </section>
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
            <DataTools
              tracker={tracker}
              todayKey={estimate.todayKey}
              notify={notify}
              onImport={(incoming, mode) => {
                update((state) =>
                  mode === "merge" ? mergeBackup(state, incoming) : incoming,
                );
                setUndo(null);
              }}
            />
            <InstallCard pwa={pwa} />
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
            <button type="button" onClick={undoChange}>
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
          title={editing ? "Edit daily total" : "Log creatine"}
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
              );
            }}
            noValidate
          >
            <p className="modal-intro">
              {editing
                ? "Update the recorded total for this day. This replaces the previous amount."
                : "Record the grams of creatine monohydrate you took. Daily entries are added together."}
            </p>
            <label className="field-label" htmlFor="dose-amount">
              Amount in grams
            </label>
            <div className="amount-input">
              <input
                id="dose-amount"
                name="amount"
                data-autofocus="true"
                autoFocus
                type="number"
                min="0.1"
                max="50"
                step="0.1"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              <span>g</span>
            </div>
            <div className="dose-presets" aria-label="Dose presets">
              {[3, 5].map((grams) => (
                <button
                  type="button"
                  key={grams}
                  aria-pressed={Number(amount) === grams}
                  onClick={() => setAmount(String(grams))}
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
              disabled={Boolean(editing)}
              value={logDate}
              onChange={(event) => {
                setLogDate(event.target.value);
                setDateChosen(true);
              }}
              onInput={(event) => {
                setLogDate(event.currentTarget.value);
                setDateChosen(true);
              }}
            />
            {Number(amount) >= 3 && (
              <div className="dose-preview">
                <span>Estimated buildup after this entry</span>
                <strong>~{Math.round(preview.fillFraction * 100)}%</strong>
              </div>
            )}
            {(editing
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
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" type="submit">
              {editing ? "Save daily total" : "Save entry"}
              <Icon name="check" size={18} />
            </button>
            <p className="modal-footnote">
              An intake log, not a dose recommendation.
            </p>
          </form>
        </Modal>
      )}
    </div>
  );
}
