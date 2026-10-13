import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Profile } from "../domain/creatine";
import { DEFAULT_PROTEIN_GOAL_G } from "../domain/protein";
import { Icon } from "./Icon";
export function ProteinSettings({
  profile,
  onChange,
  onDirtyChange,
}: {
  profile: Profile;
  onChange: (protein: NonNullable<Profile["protein"]>) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const enabled = profile.protein?.enabled ?? false;
  const savedGoal = profile.protein?.dailyTargetG ?? DEFAULT_PROTEIN_GOAL_G;
  const [goal, setGoal] = useState(String(savedGoal)),
    [error, setError] = useState("");
  const previousGoal = useRef(String(savedGoal));
  const [externalChange, setExternalChange] = useState(false);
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
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(
      new FormData(event.currentTarget).get("protein-goal"),
    );
    if (!Number.isFinite(amount) || amount < 20 || amount > 500) {
      setError("Choose a protein goal between 20 and 500 grams.");
      document.getElementById("protein-goal")?.focus();
      return;
    }
    onChange({ enabled, dailyTargetG: amount });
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
          onChange={(event) => {
            onChange({
              enabled: event.target.checked,
              dailyTargetG: savedGoal,
            });
            if (!event.target.checked) setGoal(String(savedGoal));
          }}
        />
        <span className="toggle-shape" aria-hidden="true" />
      </label>
      {enabled && (
        <form onSubmit={save} noValidate>
          {externalChange && (
            <div className="draft-notice" role="status">
              <p>Your saved protein goal changed. Your draft is still here.</p>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setGoal(String(savedGoal));
                  setError("");
                  setExternalChange(false);
                }}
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
                type="number"
                inputMode="decimal"
                min="20"
                max="500"
                step="1"
                required
                value={goal}
                onChange={(event) => {
                  setGoal(event.target.value);
                  setError("");
                }}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={`protein-goal-help${error ? " protein-goal-error" : ""}`}
              />
              <span>g</span>
            </div>
          </div>
          {error && (
            <p className="form-error" role="alert" id="protein-goal-error">
              {error}
            </p>
          )}
          <button className="button secondary" type="submit">
            Save protein goal
            <Icon name="check" size={16} />
          </button>
        </form>
      )}
      <p className="protein-setting-note">
        Turning this off hides the daily card. Recorded entries stay in your
        journal and backups.
      </p>
    </section>
  );
}
