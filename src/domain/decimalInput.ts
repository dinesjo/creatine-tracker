// Some decimal keyboards only offer a comma. Keep partial input intact until
// validation, and never let Number() interpret an empty field as zero.
export function decimalInput(text: string): number {
  const value = text.trim();
  return /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)
    ? Number(value.replace(",", "."))
    : NaN;
}
