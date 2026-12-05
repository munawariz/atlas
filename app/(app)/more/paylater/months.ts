/** `YYYY-MM` plus `n` months, or "" when `first` is not a valid month. */
export function addMonths(first: string, n: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(first);
  if (!m || !Number.isFinite(n)) return "";
  const t = Number(m[1]) * 12 + Number(m[2]) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** Inclusive month count from `first` to `last` (both `YYYY-MM`). */
export function monthSpan(first: string, last: string): number {
  const [fy, fm] = first.split("-").map(Number);
  const [ly, lm] = last.split("-").map(Number);
  return (ly - fy) * 12 + (lm - fm) + 1;
}
