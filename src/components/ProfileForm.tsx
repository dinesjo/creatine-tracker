import { FieldBar, nextField } from "./FieldBar";
import { isPhoneLayout } from "../browser/phone";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Profile } from "../domain/creatine";
import {
  validateProfileInputs,
  type ProfileField,
} from "../domain/profileInput";
import { Icon } from "./Icon";
export function ProfileForm({
  profile,
  onSave,
  onDirtyChange,
  saving = false,
}: {
  profile: Profile;
  onSave: (profile: Profile) => Promise<void>;
  saving?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const savedValues = useMemo(
    () => ({
      weight: String(profile.weightKg),
      target: String(profile.dailyTargetG),
      muscle:
        profile.skeletalMuscleMassKg === undefined
          ? ""
          : String(profile.skeletalMuscleMassKg),
      timezone: profile.timezone,
    }),
    [
      profile.weightKg,
      profile.dailyTargetG,
      profile.skeletalMuscleMassKg,
      profile.timezone,
    ],
  );
  const baseline = useRef(savedValues);
  const [values, setValues] = useState(savedValues);
  const [saveError, setSaveError] = useState("");
  const [externalChange, setExternalChange] = useState(false);
  const same = (a: typeof savedValues, b: typeof savedValues) =>
    (Object.keys(a) as ProfileField[]).every((key) => a[key] === b[key]);
  const dirty = !same(values, savedValues);
  const [error, setError] = useState<{
    field: ProfileField;
    message: string;
  } | null>(null);
  useEffect(() => {
    onDirtyChange?.(
      values.weight !== String(profile.weightKg) ||
        values.target !== String(profile.dailyTargetG) ||
        values.muscle !==
          (profile.skeletalMuscleMassKg === undefined
            ? ""
            : String(profile.skeletalMuscleMassKg)) ||
        values.timezone !== profile.timezone,
    );
  }, [
    values,
    profile.weightKg,
    profile.dailyTargetG,
    profile.skeletalMuscleMassKg,
    profile.timezone,
    onDirtyChange,
  ]);
  useEffect(() => {
    if (same(savedValues, baseline.current)) {
      if (same(values, savedValues)) setExternalChange(false);
      return;
    }
    const preserve =
      !same(values, baseline.current) && !same(values, savedValues);
    baseline.current = savedValues;
    if (preserve) setExternalChange(true);
    else {
      setValues(savedValues);
      setError(null);
      setExternalChange(false);
    }
  }, [savedValues, values]);
  const zones = useMemo(() => {
    try {
      return [
        ...new Set([
          "UTC",
          profile.timezone,
          ...Intl.supportedValuesOf("timeZone"),
        ]),
      ];
    } catch {
      return [
        ...new Set([
          "UTC",
          profile.timezone,
          "Europe/Stockholm",
          "Europe/London",
          "America/New_York",
          "Asia/Tokyo",
          "Australia/Sydney",
        ]),
      ];
    }
  }, [profile.timezone]);
  function change(field: ProfileField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setSaveError("");
    if (error?.field === field) setError(null);
  }
  function described(field: ProfileField) {
    return `${field}-help${error?.field === field ? " profile-form-error" : ""}`;
  }
  function fieldError(field: ProfileField) {
    return (
      error?.field === field && (
        <p role="alert" className="form-error" id="profile-form-error">
          {error.message}
        </p>
      )
    );
  }
  function discard() {
    baseline.current = savedValues;
    setValues(savedValues);
    setError(null);
    setSaveError("");
    setExternalChange(false);
    if (!isPhoneLayout()) document.getElementById("target")?.focus();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = validateProfileInputs(profile, {
      weight: String(data.get("weight") ?? ""),
      target: String(data.get("target") ?? ""),
      muscle: String(data.get("muscle") ?? ""),
      timezone: String(data.get("timezone") ?? ""),
    });
    if (!result.ok) {
      setError(result);
      document.getElementById(result.field)?.focus();
      return;
    }
    if (
      event.currentTarget.contains(document.activeElement) &&
      document.activeElement instanceof HTMLInputElement
    )
      document.activeElement.blur();
    try {
      await onSave(result.profile);
    } catch (reason) {
      setSaveError(
        reason instanceof Error
          ? reason.message
          : "Could not update your routine.",
      );
      return;
    }
    setSaveError("");
    setValues({
      weight: String(result.profile.weightKg),
      target: String(result.profile.dailyTargetG),
      muscle:
        result.profile.skeletalMuscleMassKg === undefined
          ? ""
          : String(result.profile.skeletalMuscleMassKg),
      timezone: result.profile.timezone,
    });
    setError(null);
    setExternalChange(false);
  }
  return (
    <form
      onSubmit={submit}
      className="settings-form"
      onKeyDown={nextField}
      noValidate
      aria-busy={saving}
    >
      {externalChange && (
        <div className="draft-notice" role="status">
          <p>
            Your saved routine changed while you were editing. Your draft is
            still here.
          </p>
          <button
            type="button"
            className="text-button"
            disabled={saving}
            onClick={discard}
          >
            Load saved routine <Icon name="arrow" size={15} />
          </button>
        </div>
      )}
      <div className="settings-row">
        <div>
          <label htmlFor="target">Daily creatine goal</label>
          <p id="target-help">
            A routine you choose, within the common 3–5 g range.
          </p>
        </div>
        <div className="input-unit">
          <input
            id="target"
            name="target"
            disabled={saving}
            type="text"
            autoComplete="off"
            enterKeyHint="next"
            inputMode="decimal"
            onFocus={(event) => event.currentTarget.select()}
            required
            value={values.target}
            onChange={(e) => change("target", e.target.value)}
            aria-invalid={error?.field === "target" || undefined}
            aria-describedby={described("target")}
          />
          <span>g</span>
        </div>
        {fieldError("target")}
      </div>
      <div className="settings-row">
        <div>
          <label htmlFor="weight">Body weight</label>
          <p id="weight-help">
            Starts with a 75 kg example. Changes recalculate all loading
            estimates.
          </p>
        </div>
        <div className="input-unit">
          <input
            id="weight"
            name="weight"
            disabled={saving}
            type="text"
            autoComplete="off"
            enterKeyHint="next"
            inputMode="decimal"
            onFocus={(event) => event.currentTarget.select()}
            required
            value={values.weight}
            onChange={(e) => change("weight", e.target.value)}
            aria-invalid={error?.field === "weight" || undefined}
            aria-describedby={described("weight")}
          />
          <span>kg</span>
        </div>
        {fieldError("weight")}
      </div>
      <div className="settings-row">
        <div>
          <label htmlFor="muscle">
            Skeletal muscle mass <span className="quiet">(optional)</span>
          </label>
          <p id="muscle-help">
            Adds a rough scale reference in the guide. Different from lean mass.
          </p>
        </div>
        <div className="input-unit">
          <input
            id="muscle"
            name="muscle"
            disabled={saving}
            type="text"
            autoComplete="off"
            enterKeyHint="next"
            inputMode="decimal"
            onFocus={(event) => event.currentTarget.select()}
            value={values.muscle}
            placeholder="—"
            onChange={(e) => change("muscle", e.target.value)}
            aria-invalid={error?.field === "muscle" || undefined}
            aria-describedby={described("muscle")}
          />
          <span>kg</span>
        </div>
        {fieldError("muscle")}
      </div>
      <div className="settings-row timezone-row">
        <div>
          <label htmlFor="timezone">Time zone</label>
          <p id="timezone-help">
            Determines when today begins. Existing dates stay as logged.
          </p>
        </div>
        <input
          id="timezone"
          name="timezone"
          disabled={saving}
          list="timezones"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          required
          value={values.timezone}
          onChange={(e) => change("timezone", e.target.value)}
          aria-invalid={error?.field === "timezone" || undefined}
          aria-describedby={described("timezone")}
        />
        <datalist id="timezones">
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </datalist>
        {fieldError("timezone")}
      </div>

      {saveError && (
        <p role="alert" className="form-error">
          {saveError}
        </p>
      )}
      <div className="settings-actions">
        <button type="submit" className="button primary" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
          <Icon name="check" size={18} />
        </button>
        {dirty && (
          <button
            type="button"
            className="text-button"
            disabled={saving}
            onClick={discard}
          >
            Discard routine changes
          </button>
        )}
      </div>
      {dirty && (
        <p className="draft-help">
          Your draft stays here as you move between pages. Save to keep it after
          closing the app.
        </p>
      )}
      <FieldBar />
    </form>
  );
}
