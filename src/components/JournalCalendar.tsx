import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { calendarRows, shiftMonthKey } from "../domain/calendar";
import { shiftDateKey, type DoseEntry } from "../domain/creatine";
import { formatQuantity } from "../domain/format";
import { Icon } from "./Icon";
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export function JournalCalendar({
  entries,
  todayKey,
  kind,
  onSelect,
}: {
  entries: DoseEntry[];
  todayKey: string;
  kind: "creatine" | "protein";
  onSelect: (date: string, grams?: number) => void;
}) {
  const currentMonth = todayKey.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [focusDate, setFocusDate] = useState(todayKey);
  const previousCurrentMonth = useRef(currentMonth);
  const pendingFocus = useRef(false);
  useEffect(() => {
    const previous = previousCurrentMonth.current;
    setMonth((selected) =>
      selected === previous || selected > currentMonth
        ? currentMonth
        : selected,
    );
    previousCurrentMonth.current = currentMonth;
  }, [currentMonth]);
  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    document
      .getElementById(`journal-day-${focusDate}`)
      ?.focus({ preventScroll: true });
  }, [focusDate, month]);
  const rows = calendarRows(month);
  const totals = new Map(entries.map((entry) => [entry.dateKey, entry.grams]));
  const recorded = entries.filter(
    (entry) => entry.dateKey.startsWith(month) && entry.dateKey <= todayKey,
  );
  const total = recorded.reduce((sum, entry) => sum + entry.grams, 0);
  const title = new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
  const activeDate =
    focusDate.startsWith(month) && focusDate <= todayKey
      ? focusDate
      : month === currentMonth
        ? todayKey
        : `${month}-01`;
  function moveMonth(offset: number) {
    const next = shiftMonthKey(month, offset);
    setMonth(next);
    setFocusDate(next === currentMonth ? todayKey : `${next}-01`);
  }
  function navigateDay(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const day = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
    const offset = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -day,
      End: 6 - day,
    }[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    let next: string;
    try {
      next = shiftDateKey(date, offset);
    } catch {
      return;
    }
    if (next > todayKey) next = todayKey;
    if (next === date) return;
    pendingFocus.current = true;
    setFocusDate(next);
    setMonth(next.slice(0, 7));
  }
  return (
    <section className="paper calendar-card" aria-labelledby="calendar-title">
      <div className="calendar-heading">
        <h2 id="calendar-title" aria-live="polite">
          {title}
        </h2>
        <div>
          <button
            type="button"
            className="icon-button calendar-previous"
            aria-label="Previous month"
            disabled={month === "0000-01"}
            onClick={() => moveMonth(-1)}
          >
            <Icon name="arrow" size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Next month"
            disabled={month >= currentMonth}
            onClick={() => moveMonth(1)}
          >
            <Icon name="arrow" size={17} />
          </button>
        </div>
      </div>
      <p className="calendar-summary">
        {recorded.length} {recorded.length === 1 ? "day" : "days"} recorded{" "}
        <span aria-hidden="true">·</span> {formatQuantity(total)} g logged
      </p>
      <table
        className="journal-calendar"
        role="grid"
        aria-label={`${kind} journal for ${title}`}
        aria-describedby="calendar-keyboard-help"
      >
        <thead>
          <tr>
            {weekdays.map((day) => (
              <th key={day} scope="col" aria-label={day}>
                {day.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((date, j) => (
                <td key={date ?? j}>
                  {date && (
                    <button
                      type="button"
                      id={`journal-day-${date}`}
                      className={`calendar-day ${totals.has(date) ? "has-entry" : ""}`}
                      aria-current={date === todayKey ? "date" : undefined}
                      tabIndex={date === activeDate ? 0 : -1}
                      disabled={date > todayKey}
                      aria-label={`${new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))}: ${totals.has(date) ? `${formatQuantity(totals.get(date)!)} grams ${kind}. Edit total.` : `No ${kind} entry. Add a record.`}`}
                      onFocus={() => setFocusDate(date)}
                      onKeyDown={(event) => navigateDay(event, date)}
                      onClick={() => onSelect(date, totals.get(date))}
                    >
                      <span>{Number(date.slice(-2))}</span>
                      {totals.has(date) && <Icon name="check" size={11} />}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="visually-hidden" id="calendar-keyboard-help">
        Use arrow keys to move between dates. Home and End move within a week.
        Enter opens the selected day.
      </p>
      <div className="calendar-footer">
        <p>Tap a recorded day to edit its total. Blank days have no entry.</p>
        {month !== currentMonth && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setMonth(currentMonth);
              setFocusDate(todayKey);
            }}
          >
            This month <Icon name="arrow" size={15} />
          </button>
        )}
      </div>
    </section>
  );
}
