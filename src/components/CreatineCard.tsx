import type { CSSProperties, ReactNode } from "react";
import { formatQuantity as number } from "../domain/format";
import { Icon } from "./Icon";

export function CreatineCard({
  total,
  goal,
  remaining,
  saving,
  error,
  undo,
  onQuickLog,
  onEdit,
  onLog,
}: {
  total: number;
  goal: number;
  remaining: number;
  saving: boolean;
  error: string;
  undo: ReactNode;
  onQuickLog: () => void;
  onEdit: () => void;
  onLog: () => void;
}) {
  const complete = remaining === 0;
  return (
    <section
      className={`paper daily-card ${complete ? "is-complete" : ""}`}
      aria-labelledby="daily-title"
    >
      <div className="card-top">
        <h2 id="daily-title">Daily creatine</h2>
        {undo}
        {complete ? (
          <button
            type="button"
            className="icon-button edit-intake"
            onClick={onEdit}
            disabled={saving}
            aria-label="Edit today’s logged creatine"
            title="Edit today’s logged creatine"
          >
            <Icon name="edit" size={18} />
          </button>
        ) : (
          <span className="quiet">Monohydrate</span>
        )}
      </div>
      {complete ? (
        <div className="logged-summary">
          <span className="logged-check">
            <Icon name="check" size={26} />
          </span>
          <p>Logged {number(total)}&nbsp;g today</p>
        </div>
      ) : (
        <>
          <div className="daily-reading">
            <div>
              <strong data-long={number(total).length >= 3}>
                {number(total)}
              </strong>
              <span> / {number(goal)} g</span>
              <p>
                {total > 0
                  ? `${number(remaining)} g left in your daily goal`
                  : "No creatine logged yet."}
              </p>
            </div>
            <svg
              className="daily-ring"
              viewBox="0 0 64 64"
              role="img"
              aria-label={`${number(total)} of ${number(goal)} grams logged`}
            >
              <circle className="ring-track" cx="32" cy="32" r="27" />
              <circle
                className="ring-fill"
                cx="32"
                cy="32"
                r="27"
                style={{ "--ring-progress": total / goal } as CSSProperties}
              />
            </svg>
          </div>
          <button
            type="button"
            className="button primary log-primary"
            disabled={saving}
            onClick={onQuickLog}
          >
            Log {number(remaining)} g
            <Icon name="arrow" />
          </button>
        </>
      )}
      <button
        type="button"
        className="text-button custom-dose"
        disabled={saving}
        onClick={onLog}
      >
        {complete ? "Log additional intake" : "Other amount or date"}
      </button>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
