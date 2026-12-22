// Pure schedule math for My Installment. No imports, so scripts/test-paylater.mjs can load it.

export interface Schedule {
  monthly_amount: number;
  first_month_date: string;
  last_month_date: string;
}

/** First and last month in order; a row saved backwards still reads as a range. */
function bounds(item: Schedule): [string, string] {
  return item.first_month_date <= item.last_month_date
    ? [item.first_month_date, item.last_month_date]
    : [item.last_month_date, item.first_month_date];
}

function nextMonth(month: string): string {
  const y = parseInt(month.slice(0, 4), 10);
  const m = parseInt(month.slice(5, 7), 10);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Every month in the schedule, inclusive (`YYYY-MM-01`). Capped so a bad range can't spin. */
export function scheduleMonths(item: Schedule): string[] {
  const [from, to] = bounds(item);
  const months: string[] = [];
  for (let c = from; months.length < 600 && c <= to; c = nextMonth(c)) months.push(c);
  return months;
}

/** What the schedules say is due in a month, paid or not. */
export function scheduledTotal(items: Schedule[], month: string): number {
  return items.reduce((sum, item) => {
    const [from, to] = bounds(item);
    return from <= month && month <= to ? sum + item.monthly_amount : sum;
  }, 0);
}

/** The first later month whose scheduled total is lower than `month`'s, or null. */
export function nextDrop(
  items: Schedule[],
  month: string
): { month: string; total: number } | null {
  const current = scheduledTotal(items, month);
  if (current <= 0) return null;
  let cursor = nextMonth(month);
  for (let i = 0; i < 600; i += 1, cursor = nextMonth(cursor)) {
    const total = scheduledTotal(items, cursor);
    if (total < current) return { month: cursor, total };
  }
  return null;
}
