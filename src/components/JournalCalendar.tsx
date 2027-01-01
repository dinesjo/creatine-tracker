import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  calendarRows,
  shiftMonthKey,
  validateMonthChoice,
} from "../domain/calendar";
import { shiftDateKey, type DoseEntry } from "../domain/creatine";
import { formatQuantity, formatCalendarDay } from "../domain/format";
import { Icon } from "./Icon";
import { Modal, DismissKeyboard } from "./Modal";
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
  active,
  entries,
  todayKey,
  kind,
  onSelect,
  onDialogChange,
}: {
  active: boolean;
  entries: DoseEntry[];
  todayKey: string;
  kind: "creatine" | "protein";
  onSelect: (date: string, grams?: number) => void;
  onDialogChange: (open: boolean) => void;
}) {
  const currentMonth = todayKey.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [focusDate, setFocusDate] = useState(todayKey);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMonth, setPickerMonth] = useState(currentMonth.slice(5));
  const [pickerYear, setPickerYear] = useState(currentMonth.slice(0, 4));
  const [pickerError, setPickerError] = useState<{
    field: "year" | "month";
    text: string;
  } | null>(null);
  useEffect(() => () => onDialogChange(false), [onDialogChange]);
  useLayoutEffect(() => {
    // A dialog in a hidden tab would still make every other tab inert.
    if (!active && pickerOpen) {
      setPickerOpen(false);
      onDialogChange(false);
    }
  }, [active, pickerOpen, onDialogChange]);
  function closePicker() {
    setPickerOpen(false);
    onDialogChange(false);
  }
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
  const title = formatCalendarDay(`${month}-01`, {
    month: "long",
    year: "numeric",
  });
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
        <h2 id="calendar-title" aria-live="polite" aria-label={title}>
          <button
            type="button"
            className="calendar-title-button"
            aria-label={`Choose month. ${title}.`}
            aria-expanded={pickerOpen}
            onClick={() => {
              setPickerMonth(month.slice(5));
              setPickerYear(month.slice(0, 4));
              setPickerError(null);
              setPickerOpen(true);
              onDialogChange(true);
            }}
          >
            <span className="calendar-title-text">
              <span>{formatCalendarDay(`${month}-01`, { month: "long" })}</span>
              <span>
                {formatCalendarDay(`${month}-01`, { year: "numeric" })}
              </span>
            </span>
            <Icon name="chevron" size={14} />
          </button>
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
                      aria-label={`${formatCalendarDay(date, { dateStyle: "full" })}: ${totals.has(date) ? `${formatQuantity(totals.get(date)!)} grams ${kind}. Edit total.` : `No ${kind} entry. Add a record.`}`}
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
      {active && pickerOpen && (
        <Modal sheet title="Choose a month" onClose={closePicker}>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              const result = validateMonthChoice(
                String(values.get("year") ?? ""),
                String(values.get("month") ?? ""),
                currentMonth,
              );
              if (!result.ok) {
                setPickerError({ field: result.field, text: result.error });
                document
                  .getElementById(`calendar-jump-${result.field}`)
                  ?.focus();
                return;
              }
              setMonth(result.month);
              setFocusDate(
                result.month === currentMonth ? todayKey : `${result.month}-01`,
              );
              closePicker();
            }}
          >
            <div className="sheet-body">
              <div className="calendar-jump-fields">
                <div>
                  <label className="field-label" htmlFor="calendar-jump-month">
                    Month
                  </label>
                  <select
                    id="calendar-jump-month"
                    name="month"
                    data-autofocus="true"
                    value={pickerMonth}
                    aria-invalid={pickerError?.field === "month" || undefined}
                    aria-describedby={
                      pickerError?.field === "month"
                        ? "calendar-jump-error"
                        : undefined
                    }
                    onChange={(event) => {
                      setPickerMonth(event.target.value);
                      setPickerError(null);
                    }}
                  >
                    {Array.from({ length: 12 }, (_, index) => {
                      const value = String(index + 1).padStart(2, "0");
                      return (
                        <option key={value} value={value}>
                          {formatCalendarDay(`2020-${value}-01`, {
                            month: "long",
                          })}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="calendar-jump-year">
                    Year
                  </label>
                  <input
                    id="calendar-jump-year"
                    name="year"
                    enterKeyHint="done"
                    onFocus={(event) => event.currentTarget.select()}
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max={Number(currentMonth.slice(0, 4))}
                    step="1"
                    required
                    value={pickerYear}
                    aria-invalid={pickerError?.field === "year" || undefined}
                    aria-describedby={
                      pickerError?.field === "year"
                        ? "calendar-jump-error"
                        : undefined
                    }
                    onChange={(event) => {
                      setPickerYear(event.target.value);
                      setPickerError(null);
                    }}
                  />
                </div>
              </div>
              {pickerError && (
                <p className="form-error" role="alert" id="calendar-jump-error">
                  {pickerError.text}
                </p>
              )}
            </div>
            <div className="modal-actions">
              <DismissKeyboard />
              <button className="button primary" type="submit">
                Open month <Icon name="arrow" size={18} />
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
