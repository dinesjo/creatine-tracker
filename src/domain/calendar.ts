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
