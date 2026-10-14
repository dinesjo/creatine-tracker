import { shiftDateKey, type TrackerState } from "../domain/creatine";
import {
  formatQuantity as number,
  formatCalendarDay as dayLabel,
  formatWeekQuantity,
} from "../domain/format";
import { Icon } from "./Icon";
export function Week({
  tracker,
  todayKey,
  onSelect,
  kind = "creatine",
  onKindChange,
}: {
  tracker: TrackerState;
  todayKey: string;
  onSelect: (date: string, grams?: number) => void;
  kind?: "creatine" | "protein";
  onKindChange?: (kind: "creatine" | "protein") => void;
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
          <p className="eyebrow">
            {kind === "protein" ? "Recorded amounts" : "Consistency"}
          </p>
          <h2 id="week-title">Your last seven days</h2>
        </div>
        <span className="quiet">{logged} of 7 logged</span>
      </div>
      {onKindChange && (
        <div
          className="journal-tabs week-categories"
          role="group"
          aria-label="Weekly journal category"
        >
          {(["creatine", "protein"] as const).map((category) => (
            <button
              type="button"
              key={category}
              aria-pressed={kind === category}
              aria-controls="week-days"
              onClick={() => onKindChange(category)}
            >
              {category === "protein" ? "Protein" : "Creatine"}
            </button>
          ))}
        </div>
      )}
      <div className="week-grid" id="week-days">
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
                {grams > 0 ? `${formatWeekQuantity(grams)} g` : "—"}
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
