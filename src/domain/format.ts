import { isDateKey } from "./creatine";
const quantity = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
/** Keep tiny positive recorded quantities distinct from an absent entry. */
export function formatQuantity(value: number): string {
  return value > 0 && value < 0.001 ? "<0.001" : quantity.format(value);
}

/** Keep high totals readable in seven columns, marking any rounded value explicitly. */
export function formatWeekQuantity(value: number): string {
  if (value < 100) return formatQuantity(value);
  const rounded = Math.round(value);
  return `${rounded === value ? "" : "~"}${quantity.format(rounded)}`;
}

const labels = new Map<string, Intl.DateTimeFormat>();
/** Calendar keys are dates, so their labels always use UTC instead of local conversion. */
export function formatCalendarDay(
  key: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
  },
): string {
  if (!isDateKey(key)) throw new RangeError("Invalid calendar date.");
  const cacheKey = JSON.stringify(options);
  let formatter = labels.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      ...options,
      timeZone: "UTC",
    });
    if (labels.size >= 32) labels.delete(labels.keys().next().value!);
    labels.set(cacheKey, formatter);
  }
  return formatter.format(new Date(`${key}T12:00:00Z`));
}
