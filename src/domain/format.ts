const quantity = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
/** Keep tiny positive recorded quantities distinct from an absent entry. */
export function formatQuantity(value: number): string {
  return value > 0 && value < 0.001 ? "<0.001" : quantity.format(value);
}
