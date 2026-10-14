import { isDateKey } from "./creatine";
export function isMonthKey(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value) && isDateKey(`${value}-01`);
}
export function shiftMonthKey(month: string, offset: number): string {
  if (!isMonthKey(month) || !Number.isSafeInteger(offset))
    throw new RangeError("Invalid calendar month.");
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const next = `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  if (!isMonthKey(next))
    throw new RangeError("Month is outside the supported calendar.");
  return next;
}
/** Monday-first rows of date-only keys. Padding cells are not outside-month dates. */
export function calendarRows(month: string): (string | null)[][] {
  if (!isMonthKey(month)) throw new RangeError("Invalid calendar month.");
  const start = new Date(`${month}-01T00:00:00Z`);
  const offset = (start.getUTCDay() + 6) % 7;
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const length = end.getUTCDate();
  return Array.from({ length: Math.ceil((offset + length) / 7) }, (_, row) =>
    Array.from({ length: 7 }, (_, column) => {
      const day = row * 7 + column - offset + 1;
      return day < 1 || day > length
        ? null
        : `${month}-${String(day).padStart(2, "0")}`;
    }),
  );
}

export type MonthChoice =
  | { ok: true; month: string }
  | { ok: false; field: "year" | "month"; error: string };
/** Validate user-entered fields against the journal's current calendar month. */
export function validateMonthChoice(
  year: string,
  month: string,
  latest: string,
): MonthChoice {
  if (!isMonthKey(latest))
    throw new RangeError("Invalid current calendar month.");
  if (!/^\d{4}$/.test(year) || Number(year) > Number(latest.slice(0, 4)))
    return {
      ok: false,
      field: "year",
      error: `Enter a four-digit year, up to ${latest.slice(0, 4)}.`,
    };
  if (!/^(0[1-9]|1[0-2])$/.test(month))
    return { ok: false, field: "month", error: "Choose a valid month." };
  const candidate = `${year}-${month}`;
  if (candidate > latest)
    return {
      ok: false,
      field: "month",
      error: "Choose this month or an earlier one.",
    };
  return { ok: true, month: candidate };
}
