// Net worth at the end of each of the last N days, for the Home sparkline.
//
// Same rule as the hero number (ATLAS.md §3.3): start-of-period wallet balances, then walk the
// transactions in order with `bump`, summing whatever `sumCash` counts (Home: every wallet, so card debt is subtracted). Pure
// and dependency-injected so it can be tested without a database.

export interface SeriesTxn {
  occurred_on: string; // YYYY-MM-DD
}

const DAY_MS = 86_400_000;

function toMs(iso: string): number {
  const [y, m, d] = iso.split("-").map((p) => parseInt(p, 10));
  return Date.UTC(y, m - 1, d);
}

function fromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The first day of an N-day window that ends on `endDay`. */
export function seriesStart(endDay: string, days = 30): string {
  return fromMs(toMs(endDay) - (days - 1) * DAY_MS);
}

/**
 * @param startBalances wallet balances at the START of the period `txns` begins in
 *        (i.e. before the first txn in `txns`)
 * @param txns every transaction from that period up to at least `endDay`
 * @param bump applies one txn to a balances map (lib/data `bumpWallet`)
 * @param sumCash sums the cash wallets of a balances map
 * @returns `days` integers, oldest first; the last is the balance at the end of `endDay`
 */
export function netWorthSeries<T extends SeriesTxn>(opts: {
  startBalances: Map<number, number>;
  txns: T[];
  endDay: string;
  days?: number;
  bump: (balances: Map<number, number>, txn: T) => void;
  sumCash: (balances: Map<number, number>) => number;
}): number[] {
  const { startBalances, txns, endDay, bump, sumCash } = opts;
  const days = opts.days ?? 30;
  const balances = new Map(startBalances);
  const ordered = txns
    .filter((t) => t.occurred_on <= endDay)
    .map((t, i) => ({ t, i }))
    .sort((a, b) =>
      a.t.occurred_on < b.t.occurred_on ? -1 : a.t.occurred_on > b.t.occurred_on ? 1 : a.i - b.i
    )
    .map((x) => x.t);

  const first = seriesStart(endDay, days);
  let cursor = 0;

  // Everything before the window only moves the starting point.
  while (cursor < ordered.length && ordered[cursor].occurred_on < first) {
    bump(balances, ordered[cursor]);
    cursor++;
  }

  const out: number[] = [];
  const firstMs = toMs(first);
  for (let i = 0; i < days; i++) {
    const day = fromMs(firstMs + i * DAY_MS);
    while (cursor < ordered.length && ordered[cursor].occurred_on <= day) {
      bump(balances, ordered[cursor]);
      cursor++;
    }
    out.push(sumCash(balances));
  }
  return out;
}
