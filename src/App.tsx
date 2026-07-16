import {
  type CSSProperties,
  type FormEvent,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  CREATINE_MODEL,
  deriveCreatineEstimate,
  formatDateKey,
  logDoseG,
  reconcileDoseDateAfterRollover,
  shiftDateKey,
  type TrackerState,
} from './domain/creatine'
import {
  clearTrackerState,
  loadTrackerStateResult,
  saveTrackerState,
  TRACKER_STORAGE_KEY,
} from './storage/trackerStore'

const CreatineScene = lazy(() =>
  import('./components/CreatineScene').then((module) => ({ default: module.CreatineScene })),
)

const MAX_UI_DAILY_G = 50

function useLiveNow() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const refresh = () => setNow(new Date())
    const interval = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return now
}

function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return reducedMotion
}

function formatOneDecimal(value: number) {
  return new Intl.NumberFormat('en', {
    maximumFractionDigits: 1,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
  }).format(value)
}

function roundToNearestFive(value: number) {
  return Math.round(value / 5) * 5
}

function dateLabel(dateKey: string, style: 'long' | 'short' = 'long') {
  const date = new Date(`${dateKey}T12:00:00Z`)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: style === 'long' ? 'long' : 'short',
    day: 'numeric',
    month: style === 'long' ? 'long' : undefined,
  }).format(date)
}

function App() {
  const now = useLiveNow()
  const reducedMotion = useReducedMotion()
  const [initialLoad] = useState(() => loadTrackerStateResult(undefined, new Date()))
  const [tracker, setTracker] = useState<TrackerState>(() => initialLoad.state)
  const trackerRef = useRef(tracker)
  const estimate = useMemo(
    () => deriveCreatineEstimate(tracker, now),
    [now, tracker],
  )
  const previewSliderMax = Math.max(
    0,
    Math.min(
      MAX_UI_DAILY_G - estimate.todayDoseG,
      Math.ceil(Math.max(5, estimate.loadingReferenceGPerDay)),
    ),
  )
  const [doseAmount, setDoseAmount] = useState('5')
  const [doseDate, setDoseDate] = useState(() => estimate.todayKey)
  const [doseDateWasChosen, setDoseDateWasChosen] = useState(false)
  const [formError, setFormError] = useState('')
  const [formErrorField, setFormErrorField] = useState<'amount' | 'date' | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [pulseKey, setPulseKey] = useState(0)
  const [previewDoseG, setPreviewDoseG] = useState(() =>
    Math.min(estimate.remainingTodayG, previewSliderMax),
  )
  const [quickLogConfirmationG, setQuickLogConfirmationG] = useState<number | null>(null)
  const initialPersistenceBlocked =
    initialLoad.status !== 'loaded' && initialLoad.status !== 'initial'
  const persistenceBlockedRef = useRef(initialPersistenceBlocked)
  const skipNextPersistRef = useRef(false)
  const [storageStatus, setStorageStatus] = useState<
    'checking' | 'saved' | 'memory-only' | 'recovery-needed'
  >(() => {
    if (
      initialLoad.status === 'corrupt' ||
      initialLoad.status === 'unsupported' ||
      initialLoad.status === 'invalid'
    ) {
      return 'recovery-needed'
    }
    if (initialLoad.status === 'unavailable') return 'memory-only'
    return 'checking'
  })
  const initialTodayKey = useRef(estimate.todayKey)
  const [weightInput, setWeightInput] = useState(String(tracker.profile.weightKg))
  const [muscleMassInput, setMuscleMassInput] = useState(
    tracker.profile.skeletalMuscleMassKg === undefined
      ? ''
      : String(tracker.profile.skeletalMuscleMassKg),
  )
  const [ageInput, setAgeInput] = useState(
    tracker.profile.age === undefined ? '' : String(tracker.profile.age),
  )
  const [targetInput, setTargetInput] = useState(String(tracker.profile.dailyTargetG))
  const [profileError, setProfileError] = useState('')
  const [profileErrorField, setProfileErrorField] = useState<
    'weight' | 'muscle-mass' | 'age' | 'target' | null
  >(null)

  useEffect(() => {
    trackerRef.current = tracker
  }, [tracker])

  useEffect(() => {
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false
      return
    }
    if (persistenceBlockedRef.current) return
    setStorageStatus(saveTrackerState(tracker) ? 'saved' : 'memory-only')
  }, [tracker])

  useEffect(() => {
    const synchronizeFromStorage = (event: StorageEvent) => {
      if (event.key !== TRACKER_STORAGE_KEY || event.newValue === null) return

      const result = loadTrackerStateResult()
      if (result.status === 'loaded') {
        persistenceBlockedRef.current = false
        skipNextPersistRef.current = true
        trackerRef.current = result.state
        setTracker(result.state)
        setWeightInput(String(result.state.profile.weightKg))
        setMuscleMassInput(
          result.state.profile.skeletalMuscleMassKg === undefined
            ? ''
            : String(result.state.profile.skeletalMuscleMassKg),
        )
        setAgeInput(
          result.state.profile.age === undefined
            ? ''
            : String(result.state.profile.age),
        )
        setTargetInput(String(result.state.profile.dailyTargetG))
        setStorageStatus('saved')
        setAnnouncement('Updated from another tab.')
        return
      }

      persistenceBlockedRef.current = true
      setStorageStatus(
        result.status === 'corrupt' ||
          result.status === 'unsupported' ||
          result.status === 'invalid'
          ? 'recovery-needed'
          : 'memory-only',
      )
    }

    window.addEventListener('storage', synchronizeFromStorage)
    return () => window.removeEventListener('storage', synchronizeFromStorage)
  }, [])

  useEffect(() => {
    const previousTodayKey = initialTodayKey.current
    setDoseDate((current) =>
      reconcileDoseDateAfterRollover(
        current,
        previousTodayKey,
        estimate.todayKey,
        doseDateWasChosen,
      ),
    )
    if (previousTodayKey !== estimate.todayKey) {
      setPreviewDoseG(Math.min(estimate.remainingTodayG, previewSliderMax))
      setQuickLogConfirmationG(null)
      setAnnouncement('')
      setFormError('')
      setFormErrorField(null)
    }
    initialTodayKey.current = estimate.todayKey
  }, [doseDateWasChosen, estimate.remainingTodayG, estimate.todayKey, previewSliderMax])

  useEffect(() => {
    setPreviewDoseG((current) => Math.min(current, previewSliderMax))
  }, [previewSliderMax])

  const previewEstimate = useMemo(() => {
    if (!Number.isFinite(previewDoseG) || previewDoseG <= 0) return estimate
    const todayTotal = tracker.doses.find((dose) => dose.dateKey === estimate.todayKey)?.grams ?? 0
    if (todayTotal + previewDoseG > MAX_UI_DAILY_G) return estimate

    try {
      return deriveCreatineEstimate(
        logDoseG(tracker, previewDoseG, estimate.todayKey),
        now,
      )
    } catch {
      return estimate
    }
  }, [estimate, now, previewDoseG, tracker])

  const lastSevenDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const dateKey = shiftDateKey(estimate.todayKey, index - 6)
      const dose = tracker.doses.find((item) => item.dateKey === dateKey)?.grams ?? 0
      return { dateKey, dose }
    })
  }, [estimate.todayKey, tracker.doses])

  const chartMaximum = Math.max(
    tracker.profile.dailyTargetG,
    ...lastSevenDays.map((day) => day.dose),
  )

  function commitDose(grams: number, dateKey: string) {
    if (!Number.isFinite(grams) || grams <= 0 || grams > MAX_UI_DAILY_G) {
      setFormError(`Enter a dose above 0 and no more than ${MAX_UI_DAILY_G} grams.`)
      setFormErrorField('amount')
      return false
    }
    if (Math.abs(grams * 2 - Math.round(grams * 2)) > Number.EPSILON * 10) {
      setFormError('Enter the dose in 0.5 gram increments.')
      setFormErrorField('amount')
      return false
    }
    if (dateKey > estimate.todayKey) {
      setFormError('Future doses cannot be logged.')
      setFormErrorField('date')
      return false
    }

    const baseTracker = trackerRef.current
    const existingTotal = baseTracker.doses.find((dose) => dose.dateKey === dateKey)?.grams ?? 0
    if (existingTotal + grams > MAX_UI_DAILY_G) {
      setFormError(`This v0 limits a daily log to ${MAX_UI_DAILY_G} grams. Check the date and amount.`)
      setFormErrorField('amount')
      return false
    }

    try {
      const nextTracker = logDoseG(baseTracker, grams, dateKey)
      trackerRef.current = nextTracker
      setTracker(nextTracker)

      if (dateKey === estimate.todayKey) {
        setPulseKey((current) => current + 1)
      }
      if (dateKey === estimate.todayKey) {
        setPreviewDoseG(0)
        setQuickLogConfirmationG(grams)
      } else {
        setQuickLogConfirmationG(null)
      }
      setFormError('')
      setFormErrorField(null)
      setAnnouncement(
        `Logged ${formatOneDecimal(grams)} grams for ${dateLabel(dateKey)}.`,
      )
      return true
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The dose could not be logged.')
      setFormErrorField(null)
      return false
    }
  }

  function submitDose(event: FormEvent) {
    event.preventDefault()
    const loggedDate = doseDate
    if (commitDose(Number(doseAmount), loggedDate) && loggedDate !== estimate.todayKey) {
      setDoseDate(estimate.todayKey)
      setDoseDateWasChosen(false)
    }
  }

  function logPreviewDose() {
    commitDose(previewDoseG, estimate.todayKey)
  }

  function choosePreviewDose(grams: number) {
    setPreviewDoseG(Math.min(grams, previewSliderMax))
    setQuickLogConfirmationG(null)
    setAnnouncement('')
    setFormError('')
    setFormErrorField(null)
  }

  function removeDose(dateKey: string) {
    const baseTracker = trackerRef.current
    const removed = baseTracker.doses.find((dose) => dose.dateKey === dateKey)
    if (!removed) return

    const nextTracker = {
      ...baseTracker,
      doses: baseTracker.doses.filter((dose) => dose.dateKey !== dateKey),
    }
    trackerRef.current = nextTracker
    setTracker(nextTracker)
    setQuickLogConfirmationG(null)
    setAnnouncement(
      `Removed ${formatOneDecimal(removed.grams)} grams from ${dateLabel(dateKey)}.`,
    )
  }

  function saveProfile(event: FormEvent) {
    event.preventDefault()
    const weightKg = Number(weightInput)
    const skeletalMuscleMassKg = muscleMassInput.trim() === ''
      ? undefined
      : Number(muscleMassInput)
    const age = ageInput.trim() === '' ? undefined : Number(ageInput)
    const dailyTargetG = Number(targetInput)

    if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 400) {
      setProfileError('Weight must be between 20 and 400 kg.')
      setProfileErrorField('weight')
      return
    }
    if (age !== undefined && (!Number.isInteger(age) || age < 1 || age > 125)) {
      setProfileError('Age must be a whole number between 1 and 125, or left blank.')
      setProfileErrorField('age')
      return
    }
    if (
      skeletalMuscleMassKg !== undefined &&
      (!Number.isFinite(skeletalMuscleMassKg) ||
        skeletalMuscleMassKg < 5 ||
        skeletalMuscleMassKg > 100 ||
        skeletalMuscleMassKg > weightKg)
    ) {
      setProfileError('Skeletal muscle mass must be between 5 and 100 kg and no more than body weight, or left blank.')
      setProfileErrorField('muscle-mass')
      return
    }
    if (!Number.isFinite(dailyTargetG) || dailyTargetG < 3 || dailyTargetG > 5) {
      setProfileError('The routine plan must stay within the studied 3–5 g/day range.')
      setProfileErrorField('target')
      return
    }

    const baseTracker = trackerRef.current
    const nextTracker: TrackerState = {
      ...baseTracker,
      profile: {
        ...baseTracker.profile,
        weightKg,
        age,
        skeletalMuscleMassKg,
        dailyTargetG,
      },
    }
    trackerRef.current = nextTracker
    setTracker(nextTracker)
    setQuickLogConfirmationG(null)
    setProfileError('')
    setProfileErrorField(null)
    setAnnouncement('Profile saved.')
  }

  function replaceUnreadableStoredData() {
    const confirmed = window.confirm(
      'Replace the unreadable saved data with the tracker currently shown? The previous browser value cannot be restored here.',
    )
    if (!confirmed) return

    if (!clearTrackerState()) {
      setStorageStatus('memory-only')
      setAnnouncement('Browser storage could not be reset.')
      return
    }

    persistenceBlockedRef.current = false
    const saved = saveTrackerState(trackerRef.current)
    setStorageStatus(saved ? 'saved' : 'memory-only')
    setAnnouncement(
      saved
        ? 'Unreadable saved data was replaced with the current tracker.'
        : 'Browser storage could not save the current tracker.',
    )
  }

  const protocolProgress = Math.round(estimate.fillFraction * 100)
  const previewProtocolProgress = Math.round(previewEstimate.fillFraction * 100)
  const previewProgressDelta = Math.max(0, previewProtocolProgress - protocolProgress)
  const previewSliderProgress = previewSliderMax > 0
    ? Math.min(100, Math.max(0, (previewDoseG / previewSliderMax) * 100))
    : 0
  const currentReferenceConcentration = Math.round(
    estimate.referenceConcentrationMmolPerKgDry,
  )
  const previewReferenceConcentration = Math.round(
    previewEstimate.referenceConcentrationMmolPerKgDry,
  )
  const previewSiteDelta = Math.max(
    0,
    previewReferenceConcentration - currentReferenceConcentration,
  )
  const baselineSymbolicUnits = CREATINE_MODEL.baselineConcentrationMmolPerKgDry
  const modeledTopUpUnits = Math.max(
    0,
    currentReferenceConcentration - baselineSymbolicUnits,
  )
  const remainingReferenceUnits = Math.max(
    0,
    CREATINE_MODEL.upperConcentrationMmolPerKgDry - previewReferenceConcentration,
  )
  const previewConcentrationDelta = Math.max(
    0,
    previewEstimate.referenceConcentrationMmolPerKgDry -
      estimate.referenceConcentrationMmolPerKgDry,
  )
  const targetProgress = Math.min(
    100,
    (estimate.todayDoseG / tracker.profile.dailyTargetG) * 100,
  )
  const sortedEntries = [...tracker.doses].sort((a, b) => b.dateKey.localeCompare(a.dateKey))
  const projectedDate = formatDateKey(estimate.projectedTargetDate, 'en-GB')
  const proposedDailyTotal =
    (tracker.doses.find((dose) => dose.dateKey === doseDate)?.grams ?? 0) +
    (Number(doseAmount) || 0)
  const doseIsAboveModelAnchor =
    proposedDailyTotal > estimate.loadingReferenceGPerDay
  const todayTotalAfterPreview = estimate.todayDoseG + previewDoseG
  const previewCanLog = previewDoseG > 0 && todayTotalAfterPreview <= MAX_UI_DAILY_G
  const previewIsAboveModelAnchor =
    todayTotalAfterPreview > estimate.loadingReferenceGPerDay
  const hasMusclePoolScale =
    estimate.referenceMusclePoolCurrentG !== undefined &&
    estimate.referenceMusclePoolUpperG !== undefined &&
    estimate.referenceMusclePoolGapG !== undefined
  const justLoggedQuickDose =
    previewDoseG === 0 && quickLogConfirmationG !== null
  const hasNoQueuedPreview = previewDoseG === 0 && !justLoggedQuickDose
  const isSaturated = estimate.fillFraction >= 1 - 1e-9
  const previewAddsModeledFill =
    previewEstimate.fillFraction > estimate.fillFraction + 1e-9
  const previewHasNoAddedFill =
    previewDoseG > 0 && !previewAddsModeledFill
  const isSaturationMaintenancePreview =
    isSaturated && previewHasNoAddedFill
  const hasVisibleDosePreview =
    previewEstimate.referenceScalePercent > estimate.referenceScalePercent + 0.001

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-lockup">
            Creatine Core <span className="brand-version">/ v0.1</span>
          </span>
        </div>
        <div className="header-meta">
          <span>{formatOneDecimal(tracker.profile.weightKg)} kg profile</span>
          <span>
            <span className={`live-dot${storageStatus === 'saved' || storageStatus === 'checking' ? '' : ' is-warning'}`} />
            {storageStatus === 'saved'
              ? 'Saved locally'
              : storageStatus === 'recovery-needed'
                ? 'Recovery needed'
              : storageStatus === 'memory-only'
                ? 'Memory only'
                : 'Checking storage'}
          </span>
        </div>
      </header>

      <main>
        {storageStatus === 'recovery-needed' && (
          <section className="storage-recovery" role="alert" aria-labelledby="storage-recovery-heading">
            <div>
              <strong id="storage-recovery-heading">Saved data was not overwritten.</strong>
              <span>
                This browser contains an unreadable or newer tracker format. The app is using a temporary starter state until you explicitly replace it.
              </span>
            </div>
            <button className="secondary-button" type="button" onClick={replaceUnreadableStoredData}>
              Replace with current tracker
            </button>
          </section>
        )}
        <section className="hero" aria-labelledby="simulation-heading">
          <div className="visual-panel">
            <p className="eyebrow">Protocol-progress simulation</p>
            <h1 className="visual-heading" id="simulation-heading">
              A living view of your <em>creatine routine.</em>
            </h1>

            <div className="scene-frame is-interactive">
              <div className="scene-viewport">
                <div className="scene-canvas-slot">
                  <Suspense
                    fallback={(
                      <div className="scene-fallback" aria-hidden="true">
                        <div className="fallback-fascicle">
                          <div className="fallback-striations" />
                          <div className="fallback-loading-sites" />
                          <div className="fallback-cutaway" />
                        </div>
                        <span className="fallback-status">Loading 3D unit map</span>
                      </div>
                    )}
                  >
                    <CreatineScene
                      currentSaturationPercent={estimate.referenceScalePercent}
                      previewSaturationPercent={previewEstimate.referenceScalePercent}
                      baselinePercent={CREATINE_MODEL.centralBaselineSaturationPercent}
                      pulseKey={pulseKey}
                      reducedMotion={reducedMotion}
                    />
                  </Suspense>
                </div>

                <div className="simulation-hud">
                  <span className="scene-corner scene-corner-upper" aria-hidden="true" />
                  <div className="hud-reading">
                    <span className="hud-label">Protocol-model total creatine</span>
                    <strong>≈{currentReferenceConcentration}<small> mmol/kg dry muscle</small></strong>
                    <span className="hud-reference-range">Reference anchors: 120 → 160</span>
                    {hasMusclePoolScale && (
                      <span className="hud-pool-scale">
                        Pool scale: ~{roundToNearestFive(estimate.referenceMusclePoolCurrentG!)} / ~{roundToNearestFive(estimate.referenceMusclePoolUpperG!)} g
                      </span>
                    )}
                  </div>
                  <span className="drag-hint">Drag the fascicle to inspect</span>
                </div>

                <span className="scene-corner scene-corner-lower" aria-hidden="true" />
              </div>

              <section className="scene-summary" aria-labelledby="scene-summary-heading">
                <span className="summary-corner" aria-hidden="true" />
                <div className="scene-summary-reading">
                  <span className="scene-summary-kicker" id="scene-summary-heading">
                    Fascicle cutaway
                  </span>
                  <output
                    id="symbolic-unit-output"
                    aria-live="off"
                    aria-label={`${previewReferenceConcentration} millimoles per kilogram dry muscle on the app's symbolic reference scale`}
                  >
                    <strong>{previewReferenceConcentration}</strong>
                    <span>mmol/kg dry muscle</span>
                  </output>
                  <small>Schematic concentration map · not to scale</small>
                </div>

                <div className="scene-legend" role="list" aria-label="Reference-scale composition">
                  <span className="legend-item" role="listitem">
                    <i className="legend-dot is-baseline" aria-hidden="true" />
                    <span>Reference start</span>
                    <strong>{baselineSymbolicUnits}</strong>
                  </span>
                  <span className="legend-item" role="listitem">
                    <i className="legend-dot is-logged" aria-hidden="true" />
                    <span>Modeled increase</span>
                    <strong>{modeledTopUpUnits}</strong>
                  </span>
                  <span
                    className={`legend-item is-preview${hasVisibleDosePreview ? '' : ' is-inactive'}`}
                    role="listitem"
                  >
                    <i className="legend-dot is-preview" aria-hidden="true" />
                    <span>Dose preview</span>
                    <strong>{previewSiteDelta > 0 ? previewSiteDelta : hasVisibleDosePreview ? '<1' : 0}</strong>
                  </span>
                  <span className="legend-item" role="listitem">
                    <i className="legend-dot is-empty" aria-hidden="true" />
                    <span>To upper anchor</span>
                    <strong>{remainingReferenceUnits}</strong>
                  </span>
                </div>
              </section>

              <form
                className="simulation-dock"
                aria-label="Dose preview and quick log"
                onSubmit={(event) => {
                  event.preventDefault()
                  logPreviewDose()
                }}
              >
                <div className="dock-status-row">
                  <div>
                    <span className="dock-kicker">
                      {justLoggedQuickDose
                        ? 'Dose logged'
                        : isSaturated && previewDoseG === 0
                          ? 'Maintenance status'
                        : hasNoQueuedPreview
                          ? 'Dose preview status'
                        : isSaturated
                          ? 'Maintenance preview'
                          : 'Live dose preview'}
                    </span>
                    <strong>
                      {justLoggedQuickDose
                        ? `${formatOneDecimal(quickLogConfirmationG!)} g added today`
                        : hasNoQueuedPreview
                          ? 'No dose queued'
                        : `${formatOneDecimal(previewDoseG)} g preview`}
                    </strong>
                  </div>
                  <div className="dock-impact">
                    <span>
                      {justLoggedQuickDose || hasNoQueuedPreview || isSaturated || previewHasNoAddedFill
                        ? 'Modeled level'
                        : 'Preview top-up'}
                    </span>
                    <strong>
                      {justLoggedQuickDose
                        ? `~${protocolProgress}%`
                        : isSaturated && previewDoseG === 0
                          ? `~${protocolProgress}% reached`
                        : hasNoQueuedPreview
                          ? `~${protocolProgress}% current`
                        : previewHasNoAddedFill
                          ? `~${protocolProgress}% unchanged`
                        : `${protocolProgress}% → ${previewProtocolProgress}%`}
                    </strong>
                  </div>
                </div>

                <div className="headroom-track" aria-hidden="true">
                  <span className="headroom-current" style={{ width: `${protocolProgress}%` }} />
                  <span
                    className="headroom-preview"
                    style={{ left: `${protocolProgress}%`, width: `${previewProgressDelta}%` }}
                  />
                </div>

                <div className="dock-control-row">
                  <div className="quick-dose-group" role="group" aria-label="Dose presets">
                    {[3, 5].map((grams) => (
                      <button
                        className="dose-preset"
                        type="button"
                        aria-pressed={previewDoseG === grams}
                        disabled={grams > previewSliderMax}
                        onClick={() => choosePreviewDose(grams)}
                        key={grams}
                      >
                        {grams} g
                      </button>
                    ))}
                  </div>
                  <label className="preview-slider">
                    <span className="sr-only">Preview dose in grams</span>
                    <input
                      id="preview-dose"
                      type="range"
                      min="0"
                      max={previewSliderMax}
                      step="0.5"
                      value={previewDoseG}
                      aria-valuetext={`${formatOneDecimal(previewDoseG)} grams`}
                      aria-describedby="preview-dose-help"
                      style={{
                        '--preview-slider-progress': `${previewSliderProgress}%`,
                      } as CSSProperties}
                      onChange={(event) => choosePreviewDose(Number(event.target.value))}
                    />
                  </label>
                  <button
                    className="dock-log-button"
                    type="submit"
                    disabled={!previewCanLog}
                  >
                    {previewDoseG > 0
                      ? `Log ${formatOneDecimal(previewDoseG)} g today`
                      : 'Choose a dose to preview'}
                  </button>
                </div>

                <div className="dock-result-row">
                  <span id="preview-dose-help">
                    {justLoggedQuickDose ? (
                      <>Central reference: <strong>{currentReferenceConcentration} / 160 mmol/kg</strong>.</>
                    ) : isSaturationMaintenancePreview ? (
                      <>No extra fill is claimed; the modeled reference stays at <strong>{currentReferenceConcentration} / 160 mmol/kg</strong>.</>
                    ) : previewHasNoAddedFill ? (
                      <>No additional modeled fill at this daily total; log only what you actually take.</>
                    ) : isSaturated && previewDoseG === 0 ? (
                      <>Modeled ceiling reached. Log only what you actually take.</>
                    ) : hasNoQueuedPreview ? (
                      <>Choose a dose to preview an additional log.</>
                    ) : (
                      <>Modeled change: <strong>+{formatOneDecimal(previewConcentrationDelta)} mmol/kg</strong>.</>
                    )}
                  </span>
                </div>
                {previewIsAboveModelAnchor && (
                  <p className="dock-caution">
                    Above the loading anchor: the model caps added effect. Verify the amount before logging.
                  </p>
                )}
                {storageStatus === 'memory-only' && (
                  <p className="dock-caution">
                    Memory only—this log will not survive a reload.
                  </p>
                )}
                {storageStatus === 'recovery-needed' && (
                  <p className="dock-caution">
                    Recovery mode—changes stay temporary until you replace the unreadable saved data.
                  </p>
                )}
              </form>
            </div>

            <p className="sr-only" aria-live="polite">{announcement}</p>

            <div className="estimate-strip">
              <div className="estimate-cell">
                <span className="metric-label">Protocol progress</span>
                <span className="metric-value">~{protocolProgress}%</span>
                <span className="metric-context">of the top-up portion; the reference baseline is already 120 / 160</span>
              </div>
              <div className="estimate-cell">
                <span className="metric-label">
                  {isSaturated
                    ? 'Modeled saturation gap'
                    : `At your ${formatOneDecimal(tracker.profile.dailyTargetG)} g plan`}
                </span>
                <span className="metric-value">~{estimate.routineDaysRemaining} dose days</span>
                <span className="metric-context">
                  {isSaturated
                    ? '0 g needed for modeled fill · continue only your chosen routine'
                    : `≈${formatOneDecimal(estimate.routinePlannedIntakeRemainingG)} g planned intake · around ${projectedDate}`}
                </span>
              </div>
              <div className="estimate-cell">
                <span className="metric-label">Loading reference</span>
                <span className="metric-value">{formatOneDecimal(estimate.loadingReferenceGPerDay)} g/day</span>
                <span className="metric-context">0.3 g/kg · optional, normally split</span>
              </div>
            </div>

            <p className="model-note">
              <strong>Each dot encodes 1 mmol/kg on the app’s total-creatine reference scale.</strong>{' '}
              Colors show model states—not compounds. Dots are not molecules, binding sites,
              measured tissue, or absorption timing.
            </p>
          </div>

          <aside className="control-rail" aria-labelledby="today-heading">
            <p className="today-date">{dateLabel(estimate.todayKey)} · {tracker.profile.timezone}</p>

            <div className="today-summary">
              <h2 className="eyebrow" id="today-heading">Today’s plan</h2>
              <div className="dose-readout">
                <strong>{formatOneDecimal(estimate.todayDoseG)}</strong>
                <span>/ {formatOneDecimal(tracker.profile.dailyTargetG)} g</span>
              </div>
              <div
                className="dose-progress"
                role="progressbar"
                aria-label="Today's logged creatine"
                aria-valuemin={0}
                aria-valuemax={Math.max(tracker.profile.dailyTargetG, estimate.todayDoseG)}
                aria-valuenow={estimate.todayDoseG}
                aria-valuetext={`${formatOneDecimal(estimate.todayDoseG)} grams logged; routine target ${formatOneDecimal(tracker.profile.dailyTargetG)} grams`}
              >
                <span style={{ width: `${targetProgress}%` }} />
              </div>
              <p className="plan-gap">
                {estimate.remainingTodayG > 0 ? (
                  <>
                    <strong>{formatOneDecimal(estimate.remainingTodayG)} g</strong>{' '}
                    remains in your chosen daily plan
                    {isSaturated ? '; modeled saturation gap is 0.' : '.'}
                  </>
                ) : (
                  <><strong>Plan logged.</strong> No biological “deficit” is implied.</>
                )}
              </p>
            </div>

            <form
              className="log-form"
              aria-labelledby="custom-log-heading"
              onSubmit={submitDose}
              noValidate
            >
              <p className="eyebrow" id="custom-log-heading">Backdate or custom log</p>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="dose-amount">Dose</label>
                  <div className="input-wrap">
                    <input
                      id="dose-amount"
                      type="number"
                      inputMode="decimal"
                      min="0.5"
                      max={MAX_UI_DAILY_G}
                      step="0.5"
                      value={doseAmount}
                      aria-invalid={formErrorField === 'amount' ? 'true' : undefined}
                      aria-describedby={formErrorField === 'amount' ? 'dose-form-error' : undefined}
                      onChange={(event) => setDoseAmount(event.target.value)}
                      required
                    />
                    <span className="input-unit">g</span>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="dose-date">Date</label>
                  <input
                    id="dose-date"
                    type="date"
                    max={estimate.todayKey}
                    value={doseDate}
                    aria-invalid={formErrorField === 'date' ? 'true' : undefined}
                    aria-describedby={formErrorField === 'date' ? 'dose-form-error' : undefined}
                    onChange={(event) => {
                      setDoseDate(event.target.value)
                      setDoseDateWasChosen(true)
                    }}
                    required
                  />
                </div>
              </div>
              <button className="primary-button" type="submit">
                Log {doseAmount || '—'} g for {dateLabel(doseDate, 'short')}
              </button>
              {formError && <p className="form-error" id="dose-form-error" role="alert">{formError}</p>}
              {doseIsAboveModelAnchor && !formError && (
                <p className="dose-caution" role="status">
                  This would put the day above the model’s loading anchor. It can be recorded, but the simulation caps any added effect; verify the amount and date.
                </p>
              )}
              {storageStatus === 'memory-only' && (
                <p className="storage-warning" role="alert">
                  Browser storage is unavailable. Changes work in this tab but will not survive a reload or tomorrow’s visit.
                </p>
              )}
              {storageStatus === 'recovery-needed' && (
                <p className="storage-warning" role="alert">
                  Changes are temporary while saved data is awaiting recovery.
                </p>
              )}
              <p className="form-success" aria-hidden="true">
                {announcement.startsWith('Logged') && !justLoggedQuickDose ? announcement : ''}
              </p>
              <p className="unit-guard">
                Grams only. Backdated entries recalculate the estimate chronologically.
              </p>
            </form>
          </aside>
        </section>

        <section className="lower-grid">
          <div className="history-section" aria-labelledby="history-heading">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">Dated intake</p>
                <h2 className="section-heading" id="history-heading">Seven-day dose trace</h2>
              </div>
              <p className="section-meta">daily totals · grams</p>
            </div>

            <div
              className="dose-chart"
              role="img"
              aria-label={`Creatine logged over the last seven days: ${lastSevenDays
                .map((day) => `${dateLabel(day.dateKey, 'short')} ${formatOneDecimal(day.dose)} grams`)
                .join(', ')}`}
            >
              {lastSevenDays.map((day) => {
                const height = Math.max(0, (day.dose / chartMaximum) * 100)
                const style = { '--bar-height': `${height}%` } as CSSProperties

                return (
                  <div
                    className={`dose-day${day.dateKey === estimate.todayKey ? ' is-today' : ''}`}
                    key={day.dateKey}
                    aria-label={`${dateLabel(day.dateKey)}: ${formatOneDecimal(day.dose)} grams`}
                  >
                    <div className="dose-bar-track" aria-hidden="true">
                      {day.dose > 0 && <span className="dose-bar-value" style={style}>{formatOneDecimal(day.dose)}g</span>}
                      <span className="dose-bar" style={{ height: `${height}%` }} />
                    </div>
                    <span className="dose-day-label">{dateLabel(day.dateKey, 'short')}</span>
                  </div>
                )
              })}
            </div>

            <div className="entry-list" aria-label="Logged dose history">
              {sortedEntries.length === 0 ? (
                <p className="empty-state">No doses logged yet.</p>
              ) : sortedEntries.slice(0, 8).map((entry) => (
                <div className="entry-row" key={entry.dateKey}>
                  <span className="entry-date">{dateLabel(entry.dateKey)}</span>
                  <span className="entry-amount">{formatOneDecimal(entry.grams)} g</span>
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => removeDose(entry.dateKey)}
                    aria-label={`Remove ${formatOneDecimal(entry.grams)} gram entry from ${dateLabel(entry.dateKey)}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="settings-section" aria-labelledby="profile-heading">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">References & planning</p>
                <h2 className="section-heading" id="profile-heading">Profile settings</h2>
              </div>
            </div>

            <form
              className="settings-form"
              aria-labelledby="profile-heading"
              onSubmit={saveProfile}
              noValidate
            >
              <div className="field">
                <label htmlFor="profile-weight">Body weight</label>
                <div className="input-wrap">
                  <input
                    id="profile-weight"
                    type="number"
                    inputMode="decimal"
                    min="20"
                    max="400"
                    step="0.5"
                    value={weightInput}
                    aria-invalid={profileErrorField === 'weight' ? 'true' : undefined}
                    aria-describedby={profileErrorField === 'weight' ? 'profile-form-error' : undefined}
                    onChange={(event) => setWeightInput(event.target.value)}
                    required
                  />
                  <span className="input-unit">kg</span>
                </div>
              </div>
              <div className="field">
                <label htmlFor="profile-muscle-mass">
                  Skeletal muscle mass <span className="field-optional">(optional)</span>
                </label>
                <div className="input-wrap">
                  <input
                    id="profile-muscle-mass"
                    type="number"
                    inputMode="decimal"
                    min="5"
                    max="100"
                    step="0.5"
                    value={muscleMassInput}
                    aria-invalid={profileErrorField === 'muscle-mass' ? 'true' : undefined}
                    aria-describedby={profileErrorField === 'muscle-mass' ? 'profile-form-error' : undefined}
                    onChange={(event) => setMuscleMassInput(event.target.value)}
                  />
                  <span className="input-unit">kg</span>
                </div>
              </div>
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="profile-age">
                    Age <span className="field-optional">(optional)</span>
                  </label>
                  <input
                    id="profile-age"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="125"
                    step="1"
                    value={ageInput}
                    aria-invalid={profileErrorField === 'age' ? 'true' : undefined}
                    aria-describedby={profileErrorField === 'age' ? 'profile-form-error' : undefined}
                    onChange={(event) => setAgeInput(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="profile-target">Routine goal</label>
                  <div className="input-wrap">
                    <input
                      id="profile-target"
                      type="number"
                      inputMode="decimal"
                      min="3"
                      max="5"
                      step="0.5"
                      value={targetInput}
                      aria-invalid={profileErrorField === 'target' ? 'true' : undefined}
                      aria-describedby={profileErrorField === 'target' ? 'profile-form-error' : undefined}
                      onChange={(event) => setTargetInput(event.target.value)}
                      required
                    />
                    <span className="input-unit">g/day</span>
                  </div>
                </div>
              </div>
              <button className="secondary-button" type="submit">Save profile</button>
              {profileError && (
                <p className="form-error" id="profile-form-error" role="alert">{profileError}</p>
              )}
              {announcement === 'Profile saved.' && (
                <p className="form-success" role="status">Profile saved locally.</p>
              )}
            </form>

            {tracker.profile.age !== undefined && tracker.profile.age < 18 && (
              <p className="adult-warning" role="status">
                This prototype is calibrated to adult guidance. A minor should discuss supplementation with a qualified clinician.
              </p>
            )}
          </div>
        </section>

        <section className="evidence-section" aria-labelledby="evidence-heading">
          <div>
            <p className="eyebrow">Evidence boundary</p>
            <h2 className="section-heading" id="evidence-heading">What the model knows—and doesn’t.</h2>
            <p className="evidence-intro">
              The estimate interpolates between published dosing milestones. It cannot know your starting stores,
              diet, absorption, retention, or individual response.
            </p>
          </div>

          <div>
            <div className="evidence-list">
              <div className="evidence-item">
                <span className="evidence-number">01</span>
                <p><strong>Routine: 3–5 g/day.</strong>Your selected {formatOneDecimal(tracker.profile.dailyTargetG)} g plan sits inside the common adult maintenance range. Loading is optional.</p>
              </div>
              <div className="evidence-item">
                <span className="evidence-number">02</span>
                <p><strong>Faster-loading reference: 0.3 g/kg/day.</strong>At {formatOneDecimal(tracker.profile.weightKg)} kg that is {formatOneDecimal(estimate.loadingReferenceGPerDay)} g/day for 5–7 days, usually divided—not a personalized instruction.</p>
              </div>
              <div className="evidence-item">
                <span className="evidence-number">03</span>
                <p><strong>Central reference: 120 → 160 mmol/kg dry muscle.</strong>The unsupplemented reference already occupies 120 of the 160 symbolic units, so the visual never starts empty.</p>
              </div>
              <div className="evidence-item">
                <span className="evidence-number">04</span>
                <p><strong>Stores change gradually.</strong>About 20 g/day for six days and 3 g/day for 28 days produced similar study-level increases; 2 g/day maintained the loaded state in that study.</p>
              </div>
              <div className="evidence-item">
                <span className="evidence-number">05</span>
                <p><strong>Protocol progress is not a measurement.</strong>The 120 → 160 mapping is a population reference. Only direct measurement could establish your concentration or response.</p>
              </div>
            </div>

            <div className="source-links" aria-label="Scientific sources">
              <a href="https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/" target="_blank" rel="noreferrer">NIH ODS</a>
              <a href="https://doi.org/10.1186/s12970-017-0173-z" target="_blank" rel="noreferrer">ISSN position stand</a>
              <a href="https://doi.org/10.1152/jappl.1996.81.1.232" target="_blank" rel="noreferrer">Hultman et al.</a>
              <a href="https://doi.org/10.1042/cs0830367" target="_blank" rel="noreferrer">Harris et al.</a>
              <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9745476/" target="_blank" rel="noreferrer">Skeletal-muscle scale</a>
              <a href="https://doi.org/10.1186/s12970-021-00412-w" target="_blank" rel="noreferrer">2021 evidence review</a>
              <a href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/performance-supplements2/creatine/how-and-when-do-i-use-it" target="_blank" rel="noreferrer">Australian Institute of Sport</a>
            </div>
            <p className="safety-note">
              <strong>Adult educational model.</strong> If you are under 18, pregnant, managing a medical condition—especially kidney-related—or taking medication, discuss creatine with a qualified clinician. Mention supplementation when interpreting creatinine-based lab results.
            </p>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span>
          Educational simulation · not medical advice · {storageStatus === 'saved' ? 'saved in this browser' : 'not currently persisted'}
        </span>
        <span>Model washout: {CREATINE_MODEL.washoutRangeDays[0]}–{CREATINE_MODEL.washoutRangeDays[1]} days</span>
      </footer>
    </div>
  )
}

export default App
