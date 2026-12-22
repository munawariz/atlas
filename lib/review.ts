// The Review page (/charts): total worth, debts and spending over a range of months.
// Pure and import-free so scripts/test-review.mjs can load it; lib/reviewData.ts reads the rows.
//
// What the records can and cannot say about the past:
//  - wallets (cards included), saving buckets and investments at cost are exact from the
//    ledger and trade logs;
//  - an installment has no purchase date and a loan no creation date, so for a past day each
//    one counts from the month of its first scheduled payment. Past figures are ESTIMATES and
//    the page labels them. Today's figure counts every one of them and is exact.

export interface ReviewTxn {
  id: number;
  occurred_on: string;
  type: "expense" | "income" | "saving" | "investment" | "transfer" | "withdrawal";
  amount: number;
  description: string | null;
  category_id: number | null;
  source_wallet_id: number | null;
  dest_wallet_id: number | null;
}

export interface ReviewCategory {
  id: number;
  name: string;
  kind: "income" | "expense" | "saving" | "investment";
  archived: boolean;
  period: "daily" | "weekly" | "monthly" | "yearly";
  is_installment: boolean;
}

export interface ReviewItem {
  id: number;
  monthly_amount: number;
  first_month_date: string;
  last_month_date: string;
  provider_id: number | null;
}

export interface ReviewLoan {
  id: number;
  person: string;
  installment: number;
  lender: string | null;
}

export interface BudgetRow {
  category_id: number;
  amount: number;
}

export interface ReviewInput {
  today: string;
  /** Opening balances are the balances at the END of this month. */
  openingMonth: string;
  opening: { wallet_id: number; balance: number }[];
  txns: ReviewTxn[];
  cardWalletIds: number[];
  categories: ReviewCategory[];
  providers: { id: number; name: string; category_id: number | null }[];
  items: ReviewItem[];
  itemPayments: { item_id: number; month: string; expense_txn_id: number | null }[];
  loans: ReviewLoan[];
  loanPayments: { id: number; loan_id: number; period_month: string; paid: boolean; amount: number | null }[];
  collections: { payment_id: number; amount: number; occurred_on: string }[];
  /** Installments known to be money lent on (loan metadata). */
  lentItemIds: number[];
  /** Ledger rows written by the Forex module, and buys it recorded without one. */
  forexTxnIds: number[];
  unlinkedForexBuys: { occurred_on: string; idr: number }[];
  /** Investment categories whose money is valued from a trade log instead of the ledger. */
  moduleCategoryIds: number[];
  /** Income category that collecting a loan books under. */
  collectionCategoryId: number | null;
  lossCategoryIds: number[];
  lendingCategoryIds: number[];
  /** Stocks, ETF, crypto and foreign currency at average cost on a day. */
  holdingsAt: (date: string) => number;
  budgetRules: (BudgetRow & { effective_from: string })[];
  budgetOverrides: (BudgetRow & { month: string })[];
}

// --- Dates ---------------------------------------------------------------------

export const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;

export function addMonths(month: string, delta: number): string {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 600; m = addMonths(m, 1)) out.push(m);
  return out;
}

export function lastDay(month: string): string {
  const next = Date.parse(`${addMonths(month, 1)}T00:00:00Z`);
  return new Date(next - 86_400_000).toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** January–June or July–December around a month. */
export function semesterOf(month: string): { from: string; to: string } {
  const year = month.slice(0, 4);
  return Number(month.slice(5, 7)) <= 6
    ? { from: `${year}-01-01`, to: `${year}-06-01` }
    : { from: `${year}-07-01`, to: `${year}-12-01` };
}

/** Keep a requested range inside the records: from the first full month to the current one. */
export function clampRange(
  from: string,
  to: string,
  openingMonth: string,
  today: string
): { from: string; to: string } {
  const first = addMonths(openingMonth, 1);
  const last = semesterOf(monthOf(today)).to;
  const clamp = (m: string) => (m < first ? first : m > last ? last : m);
  let a = clamp(from);
  let b = clamp(to);
  if (a > b) [a, b] = [b, a];
  if (a > monthOf(today)) a = monthOf(today);
  return { from: a, to: b };
}

// --- Worth on a day ------------------------------------------------------------

export interface Worth {
  total: number;
  wallets: number;
  /** Credit card debt, already inside `wallets`. Negative = the card is in credit. */
  cardOwed: number;
  savings: number;
  holdings: number;
  owedToYou: number;
  installments: number;
}

/** Months of one installment still unpaid on a day, times its monthly amount. */
function itemLeft(input: ReviewInput, item: ReviewItem, date: string, paidOn: Map<number, string>): number {
  const months = monthsBetween(
    item.first_month_date <= item.last_month_date ? item.first_month_date : item.last_month_date,
    item.first_month_date <= item.last_month_date ? item.last_month_date : item.first_month_date
  );
  const paid = new Set<string>();
  for (const p of input.itemPayments) {
    if (p.item_id !== item.id) continue;
    if (date >= input.today) {
      paid.add(monthOf(p.month));
      continue;
    }
    // Paid without a ledger row ("paid elsewhere"): the scheduled month is all there is.
    const on = (p.expense_txn_id != null && paidOn.get(p.expense_txn_id)) || monthOf(p.month);
    if (on <= date) paid.add(monthOf(p.month));
  }
  return months.filter((m) => !paid.has(m)).length * item.monthly_amount;
}

const itemStarted = (input: ReviewInput, item: ReviewItem, date: string) =>
  date >= input.today || monthOf(item.first_month_date) <= monthOf(date);

export function worthAt(input: ReviewInput, date: string): Worth {
  const openingEnd = lastDay(input.openingMonth);
  const balances = new Map<number, number>();
  for (const row of input.opening) balances.set(row.wallet_id, row.balance);
  const add = (id: number | null, delta: number) => {
    if (id != null) balances.set(id, (balances.get(id) ?? 0) + delta);
  };

  const catById = new Map(input.categories.map((c) => [c.id, c]));
  const moduleCats = new Set(input.moduleCategoryIds);
  const forexTxns = new Set(input.forexTxnIds);
  const paidOn = new Map<number, string>();
  let savings = 0;
  let loose = 0;

  for (const txn of input.txns) {
    if (txn.type === "expense") paidOn.set(txn.id, txn.occurred_on);
    if (txn.occurred_on > date) continue;

    // The same balance rule as lib/data `bumpWallet` (ATLAS.md §3.3).
    if (txn.occurred_on > openingEnd) {
      if (txn.type === "income" || txn.type === "withdrawal") add(txn.dest_wallet_id, txn.amount);
      else if (txn.type === "transfer") {
        add(txn.source_wallet_id, -txn.amount);
        add(txn.dest_wallet_id, txn.amount);
      } else add(txn.source_wallet_id, -txn.amount);
    }

    // Buckets are all-time, so rows before the opening month count too.
    if (txn.type !== "saving" && txn.type !== "investment" && txn.type !== "withdrawal") continue;
    const signed = txn.type === "withdrawal" ? -txn.amount : txn.amount;
    if (txn.category_id == null) {
      if (txn.type !== "withdrawal" && !forexTxns.has(txn.id)) loose += signed;
      continue;
    }
    const cat = catById.get(txn.category_id);
    if (!cat || cat.archived || moduleCats.has(cat.id)) continue;
    if (cat.kind === "saving" || cat.kind === "investment") savings += signed;
  }

  // Money moved into investments under a category that no longer exists is still held until
  // the Forex module records the buy it paid for (a buy entered without its own ledger row).
  for (const buy of input.unlinkedForexBuys) if (buy.occurred_on <= date) loose -= buy.idr;
  savings += Math.max(0, loose);

  const cards = new Set(input.cardWalletIds);
  let wallets = 0;
  let cardOwed = 0;
  for (const [id, value] of balances) {
    wallets += value;
    if (cards.has(id)) cardOwed -= value;
  }

  let owedToYou = 0;
  for (const loan of input.loans) {
    const slots = input.loanPayments.filter((p) => p.loan_id === loan.id);
    if (slots.length === 0) continue;
    const first = slots.reduce((min, s) => (s.period_month < min ? s.period_month : min), slots[0].period_month);
    const got = slots.map((slot) => {
      const rows = input.collections.filter((c) => c.payment_id === slot.id);
      if (date >= input.today) return slot.amount ?? (slot.paid ? loan.installment : 0);
      if (rows.length > 0) {
        return rows.reduce((sum, c) => (c.occurred_on <= date ? sum + c.amount : sum), 0);
      }
      return slot.period_month <= date ? (slot.amount ?? (slot.paid ? loan.installment : 0)) : 0;
    });
    const collectedByThen = got.some((g) => g > 0);
    if (date < input.today && monthOf(first) > monthOf(date) && !collectedByThen) continue;
    for (const g of got) owedToYou += Math.max(0, loan.installment - g);
  }

  let installments = 0;
  for (const item of input.items) {
    if (itemStarted(input, item, date)) installments += itemLeft(input, item, date, paidOn);
  }

  const holdings = Math.round(input.holdingsAt(date));
  return {
    total: wallets + savings + holdings + owedToYou - installments,
    wallets,
    cardOwed,
    savings,
    holdings,
    owedToYou,
    installments,
  };
}

/**
 * Installments that are money passed on to someone else: the debt and what they owe you cancel
 * out, so they are not a purchase. Recorded in loan metadata, or else recognised by a loan with
 * the same monthly amount covering the first month, where the provider is named after its
 * lender or its borrower.
 */
export function lentItems(input: ReviewInput): Set<number> {
  const out = new Set(input.lentItemIds);
  for (const item of input.items) {
    const provider = input.providers.find((p) => p.id === item.provider_id)?.name.toLowerCase();
    if (!provider) continue;
    const match = input.loans.some(
      (loan) =>
        loan.installment === item.monthly_amount &&
        ((!!loan.lender && provider.startsWith(loan.lender.toLowerCase())) ||
          (!!loan.person && provider.includes(loan.person.toLowerCase()))) &&
        input.loanPayments.some(
          (p) => p.loan_id === loan.id && monthOf(p.period_month) === monthOf(item.first_month_date)
        )
    );
    if (match) out.add(item.id);
  }
  return out;
}

// --- The review ----------------------------------------------------------------

export interface ReviewPick {
  id: number;
  date: string;
  description: string | null;
  amount: number;
}

export interface CategoryReview {
  id: number | null;
  name: string;
  amount: number;
  /** Change against the previous period; null when there is nothing to compare with. */
  delta: number | null;
  /** Months over budget out of months that had one; null without a budget. */
  budget: { over: number; months: number } | null;
  monthly: { month: string; amount: number; biggest: ReviewPick[] }[];
  /** The largest transactions of the whole range. */
  biggest: ReviewPick[];
}

export interface Review {
  from: string;
  to: string;
  months: number;
  inProgress: boolean;
  startDate: string;
  endDate: string;
  start: Worth;
  end: Worth;
  bars: { month: string; total: number; estimate: boolean }[];
  why: { earned: number; everyday: number; installments: number; losses: number; other: number };
  everyday: { total: number; delta: number | null; driver: string | null; categories: CategoryReview[] };
  rest: CategoryReview[];
  installmentsEnd: string | null;
}

function biggestOf(txns: ReviewTxn[]): ReviewPick[] {
  return [...txns]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((t) => ({ id: t.id, date: t.occurred_on, description: t.description, amount: t.amount }));
}

function monthlyBudget(amount: number, period: ReviewCategory["period"]): number {
  if (period === "daily") return Math.round(amount * 30.4);
  if (period === "weekly") return Math.round(amount * 4.345);
  if (period === "yearly") return Math.round(amount / 12);
  return amount;
}

function budgetFor(input: ReviewInput, categoryId: number, month: string): number {
  const override = input.budgetOverrides.find(
    (b) => b.category_id === categoryId && monthOf(b.month) === month
  );
  if (override) return override.amount;
  let best: { amount: number; effective_from: string } | null = null;
  for (const rule of input.budgetRules) {
    if (rule.category_id !== categoryId || rule.effective_from > month) continue;
    if (!best || rule.effective_from > best.effective_from) best = rule;
  }
  return best?.amount ?? 0;
}

export function buildReview(input: ReviewInput, from: string, to: string): Review {
  const months = monthsBetween(from, to);
  const startDate = lastDay(addMonths(from, -1));
  const inProgress = lastDay(to) >= input.today;
  const endDate = inProgress ? input.today : lastDay(to);
  const elapsed = months.filter((m) => m <= endDate);

  const start = worthAt(input, startDate);
  const end = worthAt(input, endDate);
  const bars = elapsed.map((month) => {
    const date = lastDay(month) >= input.today ? input.today : lastDay(month);
    return {
      month,
      total: date === endDate ? end.total : worthAt(input, date).total,
      estimate: date < input.today,
    };
  });

  // --- Spending ---------------------------------------------------------------
  const catById = new Map(input.categories.map((c) => [c.id, c]));
  const losses = new Set(input.lossCategoryIds);
  const lending = new Set(input.lendingCategoryIds);
  const installmentCats = new Set(
    input.providers.map((p) => p.category_id).filter((id): id is number => id != null)
  );
  const installmentTxns = new Set(
    input.itemPayments.map((p) => p.expense_txn_id).filter((id): id is number => id != null)
  );
  const isEveryday = (t: ReviewTxn) => {
    if (installmentTxns.has(t.id)) return false;
    if (t.category_id == null) return true;
    if (losses.has(t.category_id) || lending.has(t.category_id)) return false;
    return !installmentCats.has(t.category_id) && !catById.get(t.category_id)?.is_installment;
  };

  // Previous period of the same length, when the records cover all of it. A period in progress
  // is compared with the same number of days.
  const prevFrom = addMonths(from, -months.length);
  const comparable = prevFrom >= addMonths(input.openingMonth, 1);
  let prevEnd = lastDay(addMonths(from, -1));
  if (inProgress) {
    const same = addDays(prevFrom, dayDiff(from, endDate));
    if (same < prevEnd) prevEnd = same;
  }

  const inRange = input.txns.filter(
    (t) => t.type === "expense" && t.occurred_on >= from && t.occurred_on <= endDate
  );
  const before = comparable
    ? input.txns.filter((t) => t.type === "expense" && t.occurred_on >= prevFrom && t.occurred_on <= prevEnd)
    : [];

  function byCategory(rows: ReviewTxn[], prevRows: ReviewTxn[]): CategoryReview[] {
    const ids = new Set([...rows, ...prevRows].map((t) => t.category_id));
    return [...ids]
      .map((id) => {
        const mine = rows.filter((t) => t.category_id === id);
        const amount = mine.reduce((sum, t) => sum + t.amount, 0);
        const prev = prevRows.reduce((sum, t) => (t.category_id === id ? sum + t.amount : sum), 0);
        const monthly = months.map((month) => {
          const inMonth = mine.filter((t) => monthOf(t.occurred_on) === month);
          return {
            month,
            amount: inMonth.reduce((sum, t) => sum + t.amount, 0),
            biggest: biggestOf(inMonth),
          };
        });
        const category = id == null ? undefined : catById.get(id);
        let over = 0;
        let budgeted = 0;
        if (category && !category.is_installment) {
          for (const month of elapsed) {
            const raw = budgetFor(input, category.id, month);
            if (raw <= 0) continue;
            budgeted += 1;
            const spent = monthly.find((m) => m.month === month)?.amount ?? 0;
            if (spent > monthlyBudget(raw, category.period)) over += 1;
          }
        }
        return {
          id,
          name: category?.name ?? "Uncategorized",
          amount,
          delta: comparable ? amount - prev : null,
          budget: budgeted > 0 ? { over, months: budgeted } : null,
          monthly,
          biggest: biggestOf(mine),
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }

  const everydayAll = byCategory(inRange.filter(isEveryday), before.filter(isEveryday));
  const everydayTotal = everydayAll.reduce((sum, c) => sum + c.amount, 0);
  const everydayDelta = comparable
    ? everydayAll.reduce((sum, c) => sum + (c.delta ?? 0), 0)
    : null;
  let driver: string | null = null;
  if (everydayDelta) {
    const sign = Math.sign(everydayDelta);
    const top = [...everydayAll].sort((a, b) => sign * ((b.delta ?? 0) - (a.delta ?? 0)))[0];
    if (top && sign * (top.delta ?? 0) > 0) driver = top.name;
  }
  const rest = byCategory(inRange.filter((t) => !isEveryday(t)), []).map((c) => ({ ...c, delta: null }));

  // --- Why total worth changed -------------------------------------------------
  const forexTxns = new Set(input.forexTxnIds);
  let earned = 0;
  let lost = 0;
  let spent = 0;
  for (const t of input.txns) {
    if (t.occurred_on <= startDate || t.occurred_on > endDate) continue;
    if (t.type === "income") {
      // Getting your own money back (a loan collected, currency sold) is not earning.
      if (t.category_id !== input.collectionCategoryId && !forexTxns.has(t.id)) earned += t.amount;
    } else if (t.type === "expense") {
      if (t.category_id != null && losses.has(t.category_id)) lost += t.amount;
      else if (isEveryday(t)) spent += t.amount;
    }
  }
  const lent = lentItems(input);
  const newDebt = input.items
    .filter((i) => !lent.has(i.id) && itemStarted(input, i, endDate) && !itemStarted(input, i, startDate))
    .reduce(
      (sum, i) => sum + monthsBetween(i.first_month_date, i.last_month_date).length * i.monthly_amount,
      0
    );
  const why = {
    earned,
    everyday: -spent,
    installments: -newDebt,
    losses: -lost,
    other: end.total - start.total - (earned - spent - newDebt - lost),
  };

  const unpaid = input.items.filter((i) => itemLeft(input, i, input.today, new Map()) > 0);
  const installmentsEnd =
    inProgress && unpaid.length > 0
      ? unpaid.reduce((max, i) => (i.last_month_date > max ? i.last_month_date : max), "")
      : null;

  return {
    from,
    to,
    months: months.length,
    inProgress,
    startDate,
    endDate,
    start,
    end,
    bars,
    why,
    everyday: { total: everydayTotal, delta: everydayDelta, driver, categories: everydayAll },
    rest,
    installmentsEnd,
  };
}
