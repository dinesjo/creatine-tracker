import { FieldBar } from "./FieldBar";
import { isPhoneLayout } from "../browser/phone";
import { decimalInput } from "../domain/decimalInput";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Profile } from "../domain/creatine";
import { DEFAULT_PROTEIN_GOAL_G } from "../domain/protein";
import { Icon } from "./Icon";
import { formatQuantity } from "../domain/format";
export function ProteinSettings({
  profile,
  onChange,
  onDirtyChange,
  onToggle,
  saving = false,
}: {
  profile: Profile;
  onChange: (protein: NonNullable<Profile["protein"]>) => Promise<void>;
  onToggle: (enabled: boolean) => Promise<void>;
  saving?: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const enabled = profile.protein?.enabled ?? false;
  const savedGoal = profile.protein?.dailyTargetG ?? DEFAULT_PROTEIN_GOAL_G;
  const [goal, setGoal] = useState(String(savedGoal)),
    [error, setError] = useState("");
  const target = decimalInput(goal);
  const goalIsValid = Number.isFinite(target) && target >= 20 && target <= 500;
  const previousGoal = useRef(String(savedGoal));
  const [externalChange, setExternalChange] = useState(false);
  const dirty = enabled && goal !== String(savedGoal);
  function discard() {
    previousGoal.current = String(savedGoal);
    setGoal(String(savedGoal));
    setError("");
    setExternalChange(false);
    if (!isPhoneLayout()) document.getElementById("protein-goal")?.focus();
  }
  useEffect(() => {
    const incoming = String(savedGoal);
    if (incoming === previousGoal.current) {
      if (goal === incoming) setExternalChange(false);
      return;
    }
    if (goal !== previousGoal.current && goal !== incoming)
      setExternalChange(true);
    else {
      setGoal(incoming);
      setError("");
      setExternalChange(false);
    }
    previousGoal.current = incoming;
  }, [savedGoal, goal]);
  useEffect(() => {
    onDirtyChange(enabled && goal !== String(savedGoal));
  }, [enabled, goal, savedGoal, onDirtyChange]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = decimalInput(
      String(new FormData(event.currentTarget).get("protein-goal") ?? ""),
    );
    if (!Number.isFinite(amount) || amount < 20 || amount > 500) {
      setError("Choose a protein goal between 20 and 500 grams.");
      document.getElementById("protein-goal")?.focus();
      return;
    }
    if (
      event.currentTarget.contains(document.activeElement) &&
      document.activeElement instanceof HTMLInputElement
    )
      document.activeElement.blur();
    try {
      await onChange({ enabled, dailyTargetG: amount });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not update your protein goal.",
      );
      return;
    }
    setGoal(String(amount));
    setError("");
    setExternalChange(false);
  }
  return (
    <section className="paper protein-settings">
      <p className="eyebrow">Optional</p>
      <h2>Protein tracking</h2>
      <p>
        Add known protein amounts alongside your creatine routine. The logs stay
        separate.
      </p>
      <label className="preference-toggle">
        <span>Show protein in Today</span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Enable protein tracking"
          checked={enabled}
          aria-disabled={saving}
          onChange={async (event) => {
            // Keep keyboard focus on the switch through the async save.
            if (saving) return;
            const nextEnabled = event.target.checked;
            try {
              await onToggle(nextEnabled);
              if (!nextEnabled) setGoal(String(savedGoal));
              setError("");
            } catch (reason) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : "Could not change protein tracking.",
              );
            }
          }}
        />
        <span className="toggle-shape" aria-hidden="true" />
      </label>
      {error && !enabled && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {enabled && (
        <form onSubmit={save} noValidate aria-busy={saving}>
          {externalChange && (
            <div className="draft-notice" role="status">
              <p>Your saved protein goal changed. Your draft is still here.</p>
              <button
                type="button"
                className="text-button"
                disabled={saving}
                onClick={discard}
              >
                Load saved goal <Icon name="arrow" size={15} />
              </button>
            </div>
          )}
          <div className="settings-row">
            <div>
              <label htmlFor="protein-goal">Daily protein goal</label>
              <p id="protein-goal-help">
                120 g is an example. Choose a goal that suits your nutrition
                plan.
              </p>
            </div>
            <div className="input-unit">
              <input
                id="protein-goal"
                name="protein-goal"
                disabled={saving}
                type="text"
                inputMode="decimal"
                onFocus={(event) => event.currentTarget.select()}
                autoComplete="off"
                enterKeyHint="done"
                required
                value={goal}
                onChange={(event) => {
                  setGoal(event.target.value);
                  setError("");
                }}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={`protein-goal-help${goalIsValid ? " protein-goal-context" : ""}${error ? " protein-goal-error" : ""}`}
              />
              <span>g</span>
            </div>
            {error && (
              <p className="form-error" role="alert" id="protein-goal-error">
                {error}
              </p>
            )}
          </div>
          {goalIsValid && (
            <p className="protein-goal-context" id="protein-goal-context">
              About{" "}
              {formatQuantity(
                Math.round((target / profile.weightKg) * 10) / 10,
              )}{" "}
              g/kg at the current {formatQuantity(profile.weightKg)} kg profile.
              Your goal stays manually chosen.
            </p>
          )}
          <div className="settings-actions">
            <button
              className="button secondary"
              type="submit"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save protein goal"}
              <Icon name="check" size={16} />
            </button>
            {dirty && (
              <button
                type="button"
                className="text-button"
                disabled={saving}
                onClick={discard}
              >
                Discard protein changes
              </button>
            )}
          </div>
          {dirty && (
            <p className="draft-help">
              Your draft stays here as you move between pages. Save to keep it
              after closing the app.
            </p>
          )}
          <FieldBar single />
        </form>
      )}
      <p className="protein-setting-note">
        Turning this off hides protein from Today. Recorded entries stay in your
        journal and backups.
      </p>
    </section>
  );
}
