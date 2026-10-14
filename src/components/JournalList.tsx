import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatDateKey, type DoseEntry } from "../domain/creatine";
import { formatQuantity, formatCalendarDay } from "../domain/format";
import { Icon } from "./Icon";
type Kind = "creatine" | "protein";
type FocusRequest = {
  trigger: HTMLButtonElement;
  date?: string;
  removed?: string;
};
export function JournalList({
  entries,
  todayKey,
  kind,
  saving,
  onAdd,
  onEdit,
  onRemove,
}: {
  entries: DoseEntry[];
  todayKey: string;
  kind: Kind;
  saving: boolean;
  onAdd: () => void;
  onEdit: (date: string, grams: number) => void;
  onRemove: (date: string) => Promise<boolean>;
}) {
  const [visibleEntries, setVisibleEntries] = useState(30);
  const section = useRef<HTMLElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<FocusRequest | null>(null);
  useEffect(() => {
    setVisibleEntries(30);
    pendingFocus.current = null;
  }, [kind]);
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (
      !pending ||
      (pending.removed &&
        entries.some((entry) => entry.dateKey === pending.removed))
    )
      return;
    pendingFocus.current = null;
    // Preserve a deliberate focus change made while an asynchronous save was pending.
    if (
      document.activeElement !== pending.trigger &&
      document.activeElement !== document.body
    )
      return;
    const next = pending.date
      ? section.current?.querySelector<HTMLButtonElement>(
          `[data-entry-date="${pending.date}"] button`,
        )
      : null;
    (next ?? addButton.current)?.focus({
      preventScroll: Boolean(pending.removed),
    });
  }, [entries, visibleEntries]);
  async function remove(date: string, trigger: HTMLButtonElement) {
    const index = entries.findIndex((entry) => entry.dateKey === date);
    pendingFocus.current = {
      trigger,
      removed: date,
      date: (entries[index + 1] ?? entries[index - 1])?.dateKey,
    };
    if (!(await onRemove(date))) pendingFocus.current = null;
  }
  return (
    <section
      ref={section}
      className="paper journal"
      aria-labelledby="journal-list-title"
      aria-busy={saving}
    >
      <div className="section-heading">
        <h2 id="journal-list-title">
          {kind === "protein" ? "Protein entries" : "All entries"}
        </h2>
        <button
          ref={addButton}
          className="button secondary small"
          type="button"
          onClick={onAdd}
        >
          <Icon name="plus" size={16} /> Add entry
        </button>
      </div>
      {entries.some((entry) => entry.dateKey > todayKey) && (
        <p className="journal-future-note">
          Future dated records are kept here and excluded from current
          estimates.
        </p>
      )}
      {entries.length === 0 ? (
        <div className="empty-state">
          <Icon name="history" size={32} />
          <h3>
            {kind === "protein"
              ? "Your protein log starts here."
              : "Your routine starts here."}
          </h3>
          <p>
            {kind === "protein"
              ? "Record a known protein amount to begin."
              : "Log your first dose to begin your journal."}
          </p>
          <button className="text-button" type="button" onClick={onAdd}>
            Add your first entry <Icon name="arrow" size={16} />
          </button>
        </div>
      ) : (
        <ul className="journal-list">
          {entries.slice(0, visibleEntries).map((dose) => (
            <li key={dose.dateKey} data-entry-date={dose.dateKey}>
              <div className="journal-date">
                <span>
                  {formatCalendarDay(dose.dateKey, { day: "numeric" })}
                </span>
                <small>
                  {formatCalendarDay(dose.dateKey, { month: "short" })}
                </small>
              </div>
              <div>
                <strong>
                  {dose.dateKey > todayKey
                    ? "Future date"
                    : dose.dateKey === todayKey
                      ? "Today"
                      : formatCalendarDay(dose.dateKey, { weekday: "long" })}
                </strong>
                <span>{formatDateKey(dose.dateKey, "en-GB")}</span>
              </div>
              <span className="journal-amount">
                {formatQuantity(dose.grams)}
                <small> g</small>
              </span>
              <button
                className="icon-button"
                type="button"
                onClick={() => onEdit(dose.dateKey, dose.grams)}
                aria-label={`Edit total on ${formatDateKey(dose.dateKey, "en-GB")}`}
              >
                <Icon name="edit" size={16} />
              </button>
              <button
                className="icon-button remove-button"
                type="button"
                onClick={(event) =>
                  void remove(dose.dateKey, event.currentTarget)
                }
                disabled={saving}
                aria-label={`Remove ${formatQuantity(dose.grams)} g on ${formatDateKey(dose.dateKey, "en-GB")}`}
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
          type="button"
          onClick={(event) => {
            pendingFocus.current = {
              trigger: event.currentTarget,
              date: entries[visibleEntries]?.dateKey,
            };
            setVisibleEntries((count) => count + 30);
          }}
        >
          Show more entries ({entries.length - visibleEntries} remaining)
        </button>
      )}
    </section>
  );
}
