import { isPhoneLayout } from "./browser/phone";
import { decimalInput } from "./domain/decimalInput";
import {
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
  toDateKey,
} from "./domain/creatine";
import { useTracker } from "./hooks/useTracker";
import { useLiveNow, useReducedMotion } from "./hooks/usePreferences";
import { CoreMark, Icon } from "./components/Icon";
import { ProfileForm } from "./components/ProfileForm";
import { Modal, DismissKeyboard } from "./components/Modal";
import { DataTools } from "./components/DataTools";
import { mergeBackup, createBackup, downloadText } from "./storage/backup";
import { useNavigation, type View } from "./hooks/useNavigation";
import { useKeyboardViewport } from "./hooks/useKeyboardViewport";
import { ProteinPresets, useProteinPresets } from "./components/ProteinPresets";
import { tapFeedback } from "./browser/feedback";
import { usePwa } from "./hooks/usePwa";
import { InstallCard } from "./components/InstallCard";
import { AnatomyPreview } from "./components/AnatomyPreview";
import { logProteinG } from "./domain/protein";
import {
  editJournalTotal,
  journalTotal,
  restoreJournalChange,
  type JournalChange,
  type JournalKind,
} from "./domain/journal";
import { ProteinCard } from "./components/ProteinCard";
import { JournalCalendar } from "./components/JournalCalendar";
import { JournalList } from "./components/JournalList";
import { useAppearance } from "./hooks/useAppearance";
import { AppearanceSettings } from "./components/AppearanceSettings";
import { Week } from "./components/Week";
import { Guide } from "./components/Guide";
import { formatQuantity, formatCalendarDay as dayLabel } from "./domain/format";
import { ProteinSettings } from "./components/ProteinSettings";
type LogKind = JournalKind;
const navigation = [
  { id: "today", name: "Today" },
  { id: "history", name: "Journal" },
  { id: "guide", name: "Guide" },
  { id: "settings", name: "Settings" },
] as const;
const number = formatQuantity;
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
  const appearance = useAppearance();
  const estimate = useMemo(
    () => deriveCreatineEstimate(tracker, now),
    [tracker, now],
  );
  const { view, navigate: changeView } = useNavigation();
  useKeyboardViewport();
  const presets = useProteinPresets();
  const original = useRef({ date: "", amount: "" });
  const [exploring, setExploring] = useState(false);
  const [journalVisited, setJournalVisited] = useState(view === "history");
  const [guideVisited, setGuideVisited] = useState(view === "guide");
  const [logDate, setLogDate] = useState<string | null>(null);
  const [logKind, setLogKind] = useState<LogKind>("creatine");
  const [journalKind, setJournalKind] = useState<LogKind>("creatine");
  const [weekKind, setWeekKind] = useState<LogKind>("creatine");
  const [dateChosen, setDateChosen] = useState(false);
  const [editing, setEditing] = useState<{
    dateKey: string;
    before: number;
  } | null>(null);
  const previousToday = useRef(estimate.todayKey);
  const [amount, setAmount] = useState("5");
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<
    "amount" | "date" | "entry" | null
  >(null);
  const [message, setMessage] = useState("");
  const [toastTone, setToastTone] = useState<"info" | "success" | "error">(
    "info",
  );
  const [profileDirty, setProfileDirty] = useState(false);
  const [settingsVisited, setSettingsVisited] = useState(view === "settings");
  const [backupDirty, setBackupDirty] = useState(false);
  const [calendarDirty, setCalendarDirty] = useState(false);
  const [proteinDirty, setProteinDirty] = useState(false);
  const [undo, setUndo] = useState<JournalChange | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastRef = useRef<HTMLDivElement>(null);
  const toastReturnFocus = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const pwa = usePwa({
    canAutoUpdate: view === "today" && !message && storageStatus === "saved",
    canReload:
      !memoryDirty &&
      !saving &&
      !profileDirty &&
      !proteinDirty &&
      !backupDirty &&
      !calendarDirty &&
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
  const effectiveWeekKind = proteinEnabled ? weekKind : "creatine";
  const proteinToday =
    tracker.proteinDoses?.find((dose) => dose.dateKey === estimate.todayKey)
      ?.grams ?? 0;
  const entries = useMemo(
    () =>
      [
        ...(journalKind === "protein"
          ? (tracker.proteinDoses ?? [])
          : tracker.doses),
      ].sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    [tracker.doses, tracker.proteinDoses, journalKind],
  );
  useEffect(() => {
    if (view === "history") setJournalVisited(true);
    if (view === "guide") setGuideVisited(true);
    setBackupDirty(false);
    if (view === "settings") setSettingsVisited(true);
  }, [view]);
  function notify(
    text: string,
    options: { tone?: "info" | "success" | "error"; keepUndo?: boolean } = {},
  ) {
    setMessage(text);
    setToastTone(options.tone ?? "info");
    if (!options.keepUndo) setUndo(null);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    const expire = () => {
      if (toastRef.current?.contains(document.activeElement)) {
        toastTimer.current = setTimeout(expire, 12_000);
      } else {
        setMessage("");
        setUndo(null);
      }
    };
    toastTimer.current = setTimeout(expire, 12_000);
  }
  function dismissToast() {
    const restore = toastRef.current?.contains(document.activeElement);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setMessage("");
    setUndo(null);
    if (restore)
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body) return;
        const previous = toastReturnFocus.current;
        (previous?.isConnected && previous !== document.body
          ? previous
          : mainRef.current
        )?.focus({ preventScroll: true });
      });
  }
  function navigate(next: View) {
    changeView(next);

    mainRef.current?.focus({ preventScroll: true });
  }
  function openLog(date = estimate.todayKey, kind: LogKind = "creatine") {
    setLogKind(kind);
    setEditing(null);
    setLogDate(date);
    setDateChosen(date !== estimate.todayKey);
    original.current = {
      date,
      amount: kind === "protein" ? "" : String(tracker.profile.dailyTargetG),
    };
    setAmount(original.current.amount);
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
    original.current = { date: dateKey, amount: String(grams) };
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
      const expectedDestinationTotal = journalTotal(tracker, kind, date);
      await update((state) => {
        if (date > toDateKey(new Date(), state.profile.timezone))
          throw new Error(
            "That date is now in the future in your saved time zone. Choose today or an earlier date.",
          );
        if (editing) {
          const result = editJournalTotal(state, {
            kind,
            sourceDate: editing.dateKey,
            destinationDate: date,
            grams,
            expectedSourceTotal: editing.before,
            expectedDestinationTotal,
          });
          setUndo(result.change);
          return result.state;
        }
        const before = journalTotal(state, kind, date);
        if (before + grams > maximum + 1e-9)
          throw new Error(
            `This would exceed the ${maximum} g daily logging limit. Check the amount and date.`,
          );
        const next =
          kind === "protein"
            ? logProteinG(state, grams, date)
            : logDoseG(state, grams, date);
        setUndo({
          kind,
          entries: [
            { dateKey: date, before, after: journalTotal(next, kind, date) },
          ],
        });
        return next;
      });
      setLogDate(null);
      tapFeedback();
      setError("");
      notify(
        editing && editing.dateKey !== date
          ? `${number(grams)} g${kind === "protein" ? " protein" : ""} total moved to ${formatDateKey(date, "en-GB")}.`
          : `${number(grams)} g${kind === "protein" ? " protein" : ""} ${editing ? "total saved" : "logged"} ${date === estimate.todayKey ? "today" : `for ${formatDateKey(date, "en-GB")}`}.`,
        { tone: "success", keepUndo: true },
      );
      setEditing(null);
      return true;
    } catch (reason) {
      setErrorField("entry");
      if (!logDate && kind === "protein") {
        notify(
          reason instanceof Error ? reason.message : "Could not log protein.",
          { tone: "error" },
        );
        return false;
      }
      setError(
        reason instanceof Error ? reason.message : "Could not log the dose.",
      );
      requestAnimationFrame(() =>
        document
          .getElementById("dose-form-error")
          ?.focus({ preventScroll: false }),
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
        setUndo({
          kind,
          entries: [{ dateKey: date, before: removed.grams, after: 0 }],
        });
        return {
          ...state,
          [key]: (state[key] ?? []).filter((dose) => dose.dateKey !== date),
        };
      });
      notify(
        removedEntry
          ? "Entry removed. You can undo this."
          : "That entry has already been removed.",
        { tone: removedEntry ? "success" : "info", keepUndo: removedEntry },
      );
      return removedEntry;
    } catch (reason) {
      notify(
        reason instanceof Error
          ? reason.message
          : "Could not remove this entry.",
        { tone: "error" },
      );
      return false;
    }
  }
  async function undoChange(trigger: HTMLButtonElement) {
    if (!undo) return;
    let restored = false;
    try {
      await update((state) => {
        const next = restoreJournalChange(state, undo);
        if (!next) return state;
        restored = true;
        return next;
      });
    } catch (reason) {
      notify(
        reason instanceof Error
          ? reason.message
          : "Could not undo this change.",
        { tone: "error", keepUndo: true },
      );
      return;
    }
    setUndo(null);
    notify(
      restored
        ? "Change undone."
        : "That entry has since changed. Review it in your journal.",
      { tone: restored ? "success" : "info" },
    );
    requestAnimationFrame(() => {
      if (
        document.activeElement === document.body ||
        document.activeElement === trigger
      )
        toastRef.current
          ?.querySelector<HTMLButtonElement>(".toast-dismiss")
          ?.focus({ preventScroll: true });
    });
  }
  const movingEntry = Boolean(
    editing && logDate && editing.dateKey !== logDate,
  );
  const destinationTotal = logDate
    ? journalTotal(tracker, logKind, logDate)
    : 0;
  const enteredGrams = decimalInput(amount);
  const preview = useMemo(() => {
    if (logKind === "protein") return null;
    const grams = enteredGrams;
    if (
      !logDate ||
      !isDateKey(logDate) ||
      logDate > estimate.todayKey ||
      !Number.isFinite(grams) ||
      grams <= 0 ||
      grams > (editing ? 100 : 50) ||
      (!editing && journalTotal(tracker, logKind, logDate) + grams > 50 + 1e-9)
    )
      return null;
    try {
      const next = editing
        ? editJournalTotal(tracker, {
            kind: logKind,
            sourceDate: editing.dateKey,
            destinationDate: logDate,
            grams,
            expectedSourceTotal: editing.before,
            expectedDestinationTotal: journalTotal(tracker, logKind, logDate),
          }).state
        : logDoseG(tracker, grams, logDate);
      return deriveCreatineEstimate(next, now);
    } catch {
      return null;
    }
  }, [enteredGrams, logDate, tracker, now, estimate, editing, logKind]);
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
      <div className="compact-title" aria-hidden="true">
        {navigation.find((item) => item.id === view)?.name}
      </div>
      <main id="main" ref={mainRef} tabIndex={-1}>
        {view !== "settings" && (profileDirty || proteinDirty) && (
          <div className="preferences-notice" role="status">
            <p>Your unsaved preferences are waiting in Settings.</p>
            <button
              className="text-button"
              onClick={() => navigate("settings")}
            >
              Review changes <Icon name="arrow" size={15} />
            </button>
          </div>
        )}
        {pwa.offline && (
          <p className="offline-notice" role="status">
            {storageStatus === "saved"
              ? "You’re offline. Your entries still save on this device."
              : "You’re offline. Export a backup to keep temporary entries."}
          </p>
        )}
        {pwa.needRefresh && !message && view !== "settings" && (
          <div
            className="update-notice"
            role="status"
            onFocusCapture={pwa.keepNotice}
          >
            <div>
              <strong>
                {pwa.reloadRequired
                  ? "Reload to use the new version."
                  : "A new version of Core is available."}
              </strong>
            </div>
            <button
              className="button primary small"
              disabled={pwa.updating}
              onClick={() => void pwa.update()}
            >
              {pwa.updating
                ? "Updating…"
                : pwa.reloadRequired
                  ? "Reload app"
                  : "Update app"}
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
                {storageStatus === "version-mismatch"
                  ? "Your data uses another app version."
                  : storageStatus === "recovery-needed"
                    ? "Your saved data needs attention."
                    : externalSavedChange
                      ? "Saved history changed in another tab."
                      : "Your changes are temporary."}
              </strong>
              <p>
                {storageStatus === "version-mismatch"
                  ? "Update Core to read this history. The original data is preserved; any new entries stay temporary in this tab."
                  : storageStatus === "recovery-needed"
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
              {storageStatus === "version-mismatch" && (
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
              )}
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
          <h1 className="desktop-title">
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
          <h1 className="mobile-title">
            {view === "today"
              ? complete &&
                (!proteinEnabled ||
                  proteinToday >= tracker.profile.protein!.dailyTargetG)
                ? "All done for today."
                : "Today’s routine."
              : navigation.find((item) => item.id === view)?.name}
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
                    presets={presets.presets}
                    saving={saving}
                    onQuickLog={(grams) =>
                      void commitDose(grams, estimate.todayKey, "protein")
                    }
                    goal={tracker.profile.protein!.dailyTargetG}
                    onLog={() => openLog(estimate.todayKey, "protein")}
                  />
                )}
                <Week
                  tracker={tracker}
                  todayKey={estimate.todayKey}
                  kind={effectiveWeekKind}
                  onKindChange={proteinEnabled ? setWeekKind : undefined}
                  onSelect={(date, grams) =>
                    grams === undefined
                      ? openLog(date, effectiveWeekKind)
                      : openEdit(date, grams, effectiveWeekKind)
                  }
                />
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
                <button
                  className="button secondary explore-toggle"
                  aria-expanded={exploring}
                  aria-controls="muscle-view"
                  onClick={() => setExploring(!exploring)}
                >
                  {exploring ? "Close 3D view" : "Explore in 3D"}
                </button>
                <div id="muscle-view">
                  <AnatomyPreview reducedMotion={reducedMotion} />
                  <div className="anatomy-caption">
                    <span>Schematic anatomy · not to scale</span>
                    <span>Drag to explore</span>
                  </div>
                </div>
                <div className="model-progress">
                  <div>
                    <span className="eyebrow">Protocol progress</span>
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
                          ? "Reference protocol complete"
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
                  aria-label="Estimated protocol progress, not measured saturation"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={hasHistory ? progress : undefined}
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
                <p className="model-caption">
                  Based on study protocols. Your muscle levels aren’t measured.
                </p>
              </section>
            </div>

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
        {(view === "history" || journalVisited) && (
          <div hidden={view !== "history"}>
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
                    }}
                  >
                    {kind === "protein" ? "Protein" : "Creatine"}
                  </button>
                ))}
              </div>
            )}
            <div className="journal-layout">
              <JournalCalendar
                active={view === "history"}
                entries={entries}
                todayKey={estimate.todayKey}
                kind={journalKind}
                onDialogChange={setCalendarDirty}
                onSelect={(date, grams) =>
                  grams === undefined
                    ? openLog(date, journalKind)
                    : openEdit(date, grams, journalKind)
                }
              />
              <JournalList
                entries={entries}
                todayKey={estimate.todayKey}
                kind={journalKind}
                saving={saving}
                onAdd={() => openLog(estimate.todayKey, journalKind)}
                onEdit={(date, grams) => openEdit(date, grams, journalKind)}
                onRemove={(date) => remove(date, journalKind)}
              />
            </div>
          </div>
        )}
        {(view === "guide" || guideVisited) && (
          <div hidden={view !== "guide"}>
            <Guide tracker={tracker} />
          </div>
        )}
        {(view === "settings" || settingsVisited) && (
          <div className="settings-view" hidden={view !== "settings"}>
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
                      notify("Preferences updated.", { tone: "success" });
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
                    notify("Protein preferences updated.", { tone: "success" });
                  }}
                />
                <AppearanceSettings
                  value={appearance.appearance}
                  onChange={appearance.select}
                />
                {view === "settings" && (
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
                )}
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
          </div>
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
      <nav
        className="mobile-nav"
        aria-label="Mobile navigation"
        style={
          {
            "--tab": navigation.findIndex((item) => item.id === view),
          } as CSSProperties
        }
      >
        {navigation.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-current={view === item.id ? "page" : undefined}
            onClick={() => {
              if (view !== item.id) tapFeedback();
              navigate(item.id);
            }}
          >
            <Icon name={item.id} size={21} />
            <span>
              {item.name}
              {item.id === "settings" && (profileDirty || proteinDirty) && (
                <span
                  className="draft-dot"
                  aria-label="Unsaved changes"
                  role="img"
                />
              )}
            </span>
          </button>
        ))}
      </nav>
      {message && (
        <div
          ref={toastRef}
          className={`toast ${toastTone === "error" ? "is-error" : ""}`}
          role={toastTone === "error" ? "alert" : "status"}
          onFocusCapture={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget) &&
              event.relatedTarget instanceof HTMLElement &&
              event.relatedTarget !== document.body
            )
              toastReturnFocus.current = event.relatedTarget;
          }}
        >
          {toastTone !== "info" && (
            <Icon name={toastTone === "error" ? "alert" : "check"} size={18} />
          )}
          <span>{message}</span>
          {undo && (
            <button
              type="button"
              onClick={(event) => void undoChange(event.currentTarget)}
              disabled={saving}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            className="toast-dismiss"
            aria-label="Dismiss notification"
            onClick={dismissToast}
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
          sheet
          busy={saving}
          dirty={
            original.current.date !== logDate ||
            original.current.amount !== amount
          }
          onClose={() => {
            setLogDate(null);
            setEditing(null);
            setError("");
          }}
        >
          <form
            className="entry-form"
            onSubmit={(event) => {
              event.preventDefault();
              // Read the actual form values as well as maintaining controlled
              // state: native date pickers and autofill can update before React.
              const values = new FormData(event.currentTarget);
              commitDose(
                decimalInput(String(values.get("amount") ?? "")),
                String(values.get("date") ?? ""),
                logKind,
              );
            }}
            noValidate
            aria-busy={saving}
          >
            <div className="sheet-body">
              <p className="modal-intro">
                {editing
                  ? "Update this day’s total, or correct its date. Moving to a recorded date combines the totals."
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
                  enterKeyHint="done"
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.nativeEvent.isComposing &&
                      isPhoneLayout()
                    ) {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                  }}
                  onFocus={(event) => event.currentTarget.select()}
                  data-autofocus="true"
                  type="text"
                  autoComplete="off"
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
              {error && errorField === "amount" && (
                <p
                  className="form-error field-error"
                  role="alert"
                  id="dose-form-error"
                >
                  {error}
                </p>
              )}
              <div
                className="dose-presets"
                aria-label={
                  logKind === "protein"
                    ? "Protein amount presets"
                    : "Creatine dose presets"
                }
              >
                {(logKind === "protein" ? presets.presets : [3, 5]).map(
                  (grams) => (
                    <button
                      type="button"
                      key={grams}
                      onMouseDown={(event) => event.preventDefault()}
                      aria-pressed={enteredGrams === grams}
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
                  ),
                )}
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
                disabled={saving}
                aria-invalid={
                  (Boolean(error) && errorField === "date") || undefined
                }
                aria-describedby={`dose-date-help${movingEntry ? " dose-move-help" : ""}${error && errorField === "date" ? " dose-form-error" : ""}`}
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
              {error && errorField === "date" && (
                <p
                  className="form-error field-error"
                  role="alert"
                  id="dose-form-error"
                >
                  {error}
                </p>
              )}
              {movingEntry && editing && (
                <p className="date-move-notice" id="dose-move-help">
                  The record on {formatDateKey(editing.dateKey, "en-GB")} will
                  be moved.
                  {destinationTotal > 0
                    ? ` This date already has ${number(destinationTotal)} g. Your new amount will be added${Number.isFinite(enteredGrams) && enteredGrams > 0 ? `, making ${number(destinationTotal + enteredGrams)} g` : ""}.`
                    : " The original date will become unrecorded."}
                </p>
              )}
              <div className="entry-feedback">
                {logKind === "protein" && !editing && (
                  <ProteinPresets amount={enteredGrams} preferences={presets} />
                )}
                {preview && enteredGrams >= 3 && (
                  <div className="dose-preview">
                    <span>Protocol progress after this entry</span>
                    <strong>~{Math.round(preview.fillFraction * 100)}%</strong>
                  </div>
                )}
                {logKind === "creatine" &&
                  (editing && !movingEntry
                    ? enteredGrams
                    : enteredGrams + destinationTotal) >
                    estimate.loadingReferenceGPerDay + 1e-9 && (
                    <p className="caution">
                      Above the model’s loading reference. Added effect is
                      capped; check your amount.
                    </p>
                  )}
                {error && errorField === "entry" && (
                  <p
                    className="form-error"
                    role="alert"
                    id="dose-form-error"
                    tabIndex={-1}
                  >
                    {error}
                  </p>
                )}
              </div>
            </div>
            <div className="modal-actions">
              <DismissKeyboard />
              <button
                className="button primary"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? "Saving…"
                  : movingEntry
                    ? "Move daily total"
                    : editing
                      ? "Save daily total"
                      : "Save entry"}
                <Icon name="check" size={18} />
              </button>
              <p className="modal-footnote" id="dose-footnote">
                {logKind === "protein"
                  ? "Protein content, not the weight of your food."
                  : "An intake log, not a dose recommendation."}
              </p>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
