import Link from "next/link";
import type { CSSProperties } from "react";
import DaySwitcher from "@/components/DaySwitcher";
import CouponDueCard from "@/components/CouponDueCard";
import RefreshOnFocus from "@/components/RefreshOnFocus";
import ReviewDueButton from "@/components/ReviewDueButton";
import OpenAddButton from "@/components/OpenAddButton";
import Sparkline from "@/components/Sparkline";
import BudgetCard, { type BudgetCardData } from "@/components/BudgetCard";
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronRight,
  CreditCard,
  LineChart,
} from "@/components/icons";
import { getCreditCards } from "@/lib/creditCards";
import {
  bumpWallet,
  deriveWalletBalances,
  endOfMonth,
  getBudgetsForMonth,
  getCategories,
  getMonthTransactions,
  getPaylaterBookedAmounts,
  getPaylaterItems,
  getPaylaterPayments,
  getPaylaterProviders,
  getRecurringEntries,
  getSavingsBuckets,
  getWallets,
  monthKeyOf,
  monthlyEquivalent,
  prevMonthKey,
} from "@/lib/data";
import { itemActiveIn, loanAutoBudget } from "@/lib/autoBudget";
import { getForexAccounts, getForexRate, getForexTransactions } from "@/lib/forex";
import { getAverageBuyPerLot, getStockTargetsForMonth, getStockTrades, LOT_SIZE } from "@/lib/stocks";
import { getCouponsDue } from "@/lib/bonds";
import {
  formatDateShort,
  formatMonth,
  formatRupiah,
  formatRupiahShort,
  monthName,
  todayISO,
} from "@/lib/format";
import { netWorthSeries, seriesStart } from "@/lib/netWorthSeries";
import { addDays, dueEntries, type RecurringItem } from "@/lib/recurring";
import type { Category, Transaction } from "@/lib/types";
import StatsTabs from "./StatsTabs";
import WhereItWent from "./WhereItWent";
import type { BreakdownSlice } from "./SpendBreakdown";
import ProgressRing, { remainingLabel } from "./ProgressRing";

export const dynamic = "force-dynamic";

export const metadata = { title: "Home · Atlas" };

const SPARK_DAYS = 30;

/** Card entrance: --animate-rise, staggered 40ms, five cards at most. */
function rise(i: number): CSSProperties {
  return { animation: "var(--animate-rise)", animationDelay: `${Math.min(i, 4) * 40}ms` };
}

const CARD = "rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string; tab?: string }>;
}) {
  const { d, tab } = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(d ?? "") ? (d as string) : todayISO();
  const monthKey = monthKeyOf(day);

  // The sparkline reaches 29 days back; early in a month that is into the previous one.
  const sparkNeedsPrev = seriesStart(day, SPARK_DAYS) < monthKey;
  const prevKey = prevMonthKey(monthKey);

  const [
    wallets,
    categories,
    monthTxns,
    startBalances,
    budgets,
    loanAuto,
    paylaterItems,
    paylaterPayments,
    providers,
    forexAccounts,
    stockTargets,
    stockTrades,
    savingsBuckets,
    avgBuy,
    creditCards,
    recurring,
    prevTxns,
    prevStartBalances,
  ] = await Promise.all([
    getWallets(),
    getCategories(true),
    getMonthTransactions(monthKey),
    deriveWalletBalances(prevKey),
    getBudgetsForMonth(monthKey),
    loanAutoBudget(monthKey),
    getPaylaterItems(),
    getPaylaterPayments(),
    getPaylaterProviders(),
    getForexAccounts(),
    getStockTargetsForMonth(monthKey),
    getStockTrades(endOfMonth(monthKey)),
    getSavingsBuckets(endOfMonth(monthKey)),
    getAverageBuyPerLot(),
    getCreditCards(),
    getRecurringEntries(),
    sparkNeedsPrev ? getMonthTransactions(prevKey) : Promise.resolve([] as Transaction[]),
    sparkNeedsPrev ? deriveWalletBalances(prevMonthKey(prevKey)) : Promise.resolve(null),
  ]);

  const catById = new Map(categories.map((c) => [c.id, c]));

  // A reminder is about now, so it stays off other days.
  const today = todayISO();
  const dueSoon =
    day === today ? dueEntries(recurring, categories, wallets, addDays(today, 6)) : [];
  // Bond coupons waiting on a decision. Same rule: today's view only, and nothing books itself.
  const couponsDue = day === today ? await getCouponsDue(addDays(today, 6)) : [];

  // A credit card is a wallet that runs negative (lib/creditCards.ts). Home net worth is the
  // money in the wallets minus what is owed on cards; the wallet chips leave cards out.
  const cardWalletIds = new Set(creditCards.map((c) => c.wallet_id));
  const cashWallets = wallets.filter((w) => !cardWalletIds.has(w.id));
  const cardWallets = wallets.filter((w) => cardWalletIds.has(w.id));

  // =========================================================================
  // Net worth at the end of the selected day
  //
  // Start-of-month balances, then walk this month's rows up to and including the day.
  // This is implementation #3 of the balance rule (ATLAS.md §3.3) and must agree with the
  // trigger and with deriveWalletBalances exactly.
  // =========================================================================
  const balances = new Map(startBalances);
  let dayDelta = 0;

  // Card wallets count with their negative balance, so a swipe lowers net worth and paying
  // the bill leaves it where it is.
  const sumCash = (map: Map<number, number>) => {
    let total = 0;
    for (const value of map.values()) total += value;
    return total;
  };

  for (const txn of monthTxns) {
    if (txn.occurred_on > day) continue;
    const before = sumCash(balances);
    bumpWallet(balances, txn);
    if (txn.occurred_on === day) dayDelta += sumCash(balances) - before;
  }

  const netWorth = sumCash(balances);
  const dayBase = netWorth - dayDelta;
  const dayPct = dayBase !== 0 ? (dayDelta / Math.abs(dayBase)) * 100 : null;

  // 30 daily points ending on the selected day, same rule as the number above. One pass over
  // the transactions since day-29 (plus last month's when the window crosses a month edge).
  const spark =
    wallets.length === 0
      ? []
      : netWorthSeries({
          startBalances: sparkNeedsPrev && prevStartBalances ? prevStartBalances : startBalances,
          txns: sparkNeedsPrev ? [...prevTxns, ...monthTxns] : monthTxns,
          endDay: day,
          days: SPARK_DAYS,
          bump: bumpWallet,
          sumCash,
        });
  const sparkChange = spark.length >= 2 ? spark[spark.length - 1] - spark[0] : 0;

  // =========================================================================
  // Overview data
  // =========================================================================
  const dayTxns = monthTxns.filter((t) => t.occurred_on === day);
  const dayExpenseTxns = dayTxns.filter((t) => t.type === "expense");
  const daySpend = dayExpenseTxns.reduce((sum, t) => sum + t.amount, 0);
  const dayIncome = dayTxns
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + t.amount, 0);

  const monthExpense = monthTxns
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);

  // --- Spend per category, this month --------------------------------------
  const spentByCategory = new Map<number, number>();
  for (const txn of monthTxns) {
    if (txn.category_id == null) continue;
    const signed = txn.type === "withdrawal" ? -txn.amount : txn.amount;
    if (txn.type === "transfer") continue;
    spentByCategory.set(
      txn.category_id,
      (spentByCategory.get(txn.category_id) ?? 0) + signed
    );
  }

  // --- Daily budgets, scoped to the selected day ----------------------------
  const dailyRows = categories
    .filter((c) => c.period === "daily" && c.kind === "expense" && !c.archived)
    .map((category) => {
      const budget = budgets.get(category.id)?.amount ?? 0;
      const spent = dayTxns
        .filter((t) => t.category_id === category.id)
        .reduce((sum, t) => sum + t.amount, 0);
      const pct = budget > 0 ? (spent / budget) * 100 : 0;
      return { category, budget, spent, pct };
    })
    .filter((row) => row.budget > 0 || row.spent > 0)
    .sort((a, b) => b.pct - a.pct);

  // --- Budget vs actual, monthly equivalents --------------------------------
  const budgetCards: BudgetCardData[] = (["expense", "income", "saving"] as const).map((kind) => {
    const rows = categories
      .filter((c) => c.kind === kind && !c.archived)
      // Installment categories are fixed and non-actionable — they live on their own tab.
      .filter((c) => !c.is_installment)
      .map((category) => {
        const auto =
          loanAuto && category.id === loanAuto.category_id ? loanAuto : null;
        const raw = auto?.amount ?? budgets.get(category.id)?.amount ?? 0;
        if (raw <= 0) return null;

        const budget = auto ? raw : monthlyEquivalent(raw, category.period);
        // Always the whole month: the budget beside it is a month's worth at every cadence.
        const actual = spentByCategory.get(category.id) ?? 0;

        const pct = budget > 0 ? (actual / budget) * 100 : 0;
        return { category, budget, actual, pct, auto: Boolean(auto) };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => b.pct - a.pct);

    return {
      kind,
      label:
        kind === "expense"
          ? "Expense limits"
          : kind === "income"
            ? "Income targets"
            : "Saving targets",
      rows,
      budgetTotal: rows.reduce((sum, r) => sum + r.budget, 0),
      actualTotal: rows.reduce((sum, r) => sum + r.actual, 0),
    };
  });
  const expenseCard = budgetCards[0];
  // Income and saving targets no longer render on Home: income belongs to /more/budgets,
  // saving to the Saving tab below.
  const savingCard = budgetCards[2];

  // --- Month: left to spend ---------------------------------------------------
  // Total expense limits minus spent (the same totals as the Expense limits rows).
  const limitsTotal = expenseCard.budgetTotal;
  const limitsSpent = expenseCard.actualTotal;
  const leftToSpend = limitsTotal - limitsSpent;
  const monthYear = parseInt(monthKey.slice(0, 4), 10);
  const monthNum = parseInt(monthKey.slice(5, 7), 10);
  const daysInMonth = new Date(Date.UTC(monthYear, monthNum, 0)).getUTCDate();
  const isCurrentMonth = monthKey === monthKeyOf(today);
  const dayOfMonth = parseInt(today.slice(8, 10), 10);
  const daysLeft = daysInMonth - dayOfMonth + 1; // today included
  const perDayLeft = leftToSpend > 0 && daysLeft > 0 ? leftToSpend / daysLeft : null;
  const spentPctOfLimits = limitsTotal > 0 ? (limitsSpent / limitsTotal) * 100 : 0;

  // --- Where it went --------------------------------------------------------
  const expenseTxns = monthTxns.filter((t) => t.type === "expense");
  const byCategory = new Map<number | null, BreakdownSlice>();
  for (const txn of expenseTxns) {
    const key = txn.category_id;
    const name =
      key != null ? (catById.get(key)?.name ?? "Uncategorized") : "Uncategorized";
    let slice = byCategory.get(key);
    if (!slice) {
      slice = { categoryId: key, name, total: 0, transactions: [] };
      byCategory.set(key, slice);
    }
    slice.total += txn.amount;
    slice.transactions.push({
      id: txn.id,
      description: txn.description,
      amount: txn.amount,
      occurred_on: txn.occurred_on,
    });
  }

  const allSlices = [...byCategory.values()].sort((a, b) => b.total - a.total);
  // Top 8 plus a single "Other" in the data (the "All" list); Home draws 3 + Other.
  const slices: BreakdownSlice[] = allSlices.slice(0, 8);
  const rest = allSlices.slice(8);
  if (rest.length > 0) {
    slices.push({
      categoryId: null,
      name: `Other (${rest.length})`,
      total: rest.reduce((sum, s) => sum + s.total, 0),
      transactions: rest.flatMap((s) => s.transactions),
    });
  }
  for (const slice of slices) {
    slice.transactions.sort((a, b) => b.amount - a.amount);
  }

  // --- Forex, shown separately and never inside net worth --------------------
  const forexRows = await Promise.all(
    forexAccounts
      .filter((account) => account.units !== 0)
      .map(async (account) => {
        const txns = await getForexTransactions(account.id);
        const after = txns.filter((t) => t.occurred_on > day);
        // Walk back from the current balance to the balance on the selected day.
        let unitsThen = account.units;
        for (const txn of after) {
          unitsThen += txn.direction === "buy" ? -txn.units : txn.units;
        }
        const rate = await getForexRate(account.currency);
        return { account, units: unitsThen, rate };
      })
  );
  const forexTotal = forexRows.reduce((sum, r) => sum + Math.round(r.units * r.rate), 0);

  // Credit cards: owed is the negative of the balance; a positive balance is credit.
  const cardsOwed = -cardWallets.reduce((sum, w) => sum + (balances.get(w.id) ?? 0), 0);

  // --- Needs attention --------------------------------------------------------
  const isNewUser = wallets.length === 0;
  const attention: AttentionRow[] = [];
  for (const row of expenseCard.rows.filter((r) => r.pct > 100)) {
    attention.push({
      key: `over-${row.category.id}`,
      href: `/history?m=${monthKey}&category=${row.category.id}`,
      tone: "over",
      title: `${row.category.name} is over limit`,
      sub: (
        <>
          <span className="tabular-nums">{formatRupiahShort(row.actual)}</span> of{" "}
          <span className="tabular-nums">{formatRupiahShort(row.budget)}</span> ·{" "}
          {Math.round(row.pct)}%
        </>
      ),
    });
  }
  for (const item of dueSoon.filter((i) => i.next_due < today)) {
    attention.push(dueRow(item, today, "overdue"));
  }
  for (const item of dueSoon.filter((i) => i.next_due >= today)) {
    attention.push(dueRow(item, today, "due"));
  }
  const readyCount = dueSoon.filter((i) => i.next_due <= today).length;
  const attentionShown = attention.slice(0, 4);

  const monthLabel = monthName(monthNum);

  return (
    <div className="space-y-3 privacy-scope">
      <RefreshOnFocus />

      <DaySwitcher day={day} />

      <StatsTabs
        initialTab={tab === "saving" ? 2 : tab === "installments" ? 1 : 0}
        overview={
          <div className="space-y-3">
            {/* --- Net worth hero -------------------------------------- */}
            <section
              className="rounded-[var(--radius-card)] bg-hero p-5 on-forest"
              style={rise(0)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="label" style={{ color: "var(--color-forest-300)" }}>
                  Net worth · end of day
                </div>
                <Link
                  href="/charts"
                  aria-label="Open review"
                  className="-mr-2 -mt-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-forest-200 no-underline transition-colors hover:bg-hero-hover"
                >
                  <LineChart size={20} />
                </Link>
              </div>

              <div className="-mt-1 font-display text-[38px] font-extrabold leading-none tracking-[-0.03em] text-white tabular-nums">
                {formatRupiah(netWorth)}
              </div>

              {isNewUser ? (
                <>
                  <p className="mt-2 text-[13px]" style={{ color: "var(--color-forest-200)" }}>
                    Add your wallets to see your net worth.
                  </p>
                  <Link
                    href="/more/wallets"
                    className="btn btn-accent mt-4 inline-flex no-underline"
                  >
                    Add your wallets
                  </Link>
                </>
              ) : (
                <>
                  <div className="mt-2 flex items-center gap-2">
                    {/* Colour by class, not inline style: privacy mode turns the text
                        transparent and an inline colour would override it. */}
                    <span
                      className={`text-[13px] font-semibold tabular-nums ${
                        dayDelta >= 0 ? "text-lime-500" : "text-negative-500"
                      }`}
                    >
                      {dayDelta >= 0 ? "▲" : "▼"} {formatRupiah(Math.abs(dayDelta))} today
                    </span>
                    {dayPct != null && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[12px] font-bold"
                        style={{
                          background: "rgb(211 250 83 / 0.14)",
                          color:
                            dayDelta >= 0
                              ? "var(--color-lime-500)"
                              : "var(--color-negative-500)",
                        }}
                      >
                        {dayPct >= 0 ? "+" : "-"}
                        {Math.abs(dayPct).toFixed(1)}%
                      </span>
                    )}
                  </div>

                  <Sparkline
                    points={spark}
                    label={`Net worth ${sparkChange >= 0 ? "up" : "down"} ${formatRupiah(
                      Math.abs(sparkChange)
                    )} over ${SPARK_DAYS} days`}
                  />

                  {/* Two rows that scroll sideways, filled down then across. A column is half
                      the hero so the next one peeks in, and widens rather than clip an amount:
                      the column sizes to its cells, and the name is kept out of that width. */}
                  <div className="mt-4 [container-type:inline-size]">
                    <div
                      className={`grid snap-x snap-mandatory auto-cols-max grid-flow-col gap-x-3 gap-y-2.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                        cashWallets.length > 2 ? "grid-rows-[repeat(2,auto)]" : "grid-rows-[auto]"
                      }`}
                    >
                      {cashWallets.map((wallet) => (
                        <div
                          key={wallet.id}
                          className="min-w-[max(124px,calc((100cqw-40px)/2))] snap-start"
                        >
                          <div className="w-0 min-w-full truncate text-[12px] font-semibold text-forest-200">
                            {wallet.name}
                          </div>
                          <div className="priv-left whitespace-nowrap font-display text-[15px] font-bold text-white tabular-nums">
                            {formatRupiah(balances.get(wallet.id) ?? 0)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {(cardWallets.length > 0 || forexRows.length > 0) && (
                    <div
                      className="mt-4 border-t"
                      style={{ borderColor: "rgb(255 255 255 / 0.14)" }}
                    >
                      {cardWallets.length > 0 && (
                        <Link
                          href="/more/cards"
                          className="flex min-h-11 items-center gap-2 text-[13px] no-underline"
                        >
                          <CreditCard
                            size={14}
                            className="shrink-0"
                            style={{ color: "var(--color-forest-100)" }}
                          />
                          <span className="flex-1" style={{ color: "var(--color-forest-100)" }}>
                            {cardsOwed < 0 ? "Card credit, included above" : "Card debt, already subtracted"}
                          </span>
                          <span className="font-bold text-white tabular-nums">
                            {formatRupiah(Math.abs(cardsOwed))}
                          </span>
                          <ChevronRight size={16} style={{ color: "var(--color-forest-300)" }} />
                        </Link>
                      )}
                      {forexRows.length > 0 && (
                        <Link
                          href="/forex"
                          className={`flex min-h-11 items-center gap-2 text-[13px] no-underline ${
                            cardWallets.length > 0 ? "border-t border-dashed" : ""
                          }`}
                          style={{ borderColor: "rgb(255 255 255 / 0.14)" }}
                        >
                          <span className="flex-1" style={{ color: "var(--color-forest-100)" }}>
                            Forex{" "}
                            <span className="text-[12px]" style={{ color: "var(--color-forest-300)" }}>
                              held separately, not part of net worth
                            </span>
                          </span>
                          <span className="font-bold text-white tabular-nums">
                            {formatRupiah(forexTotal)}
                          </span>
                          <ChevronRight size={16} style={{ color: "var(--color-forest-300)" }} />
                        </Link>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* --- Needs attention / Get set up ------------------------- */}
            {isNewUser ? (
              <section className={`${CARD} px-4 py-3.5`} style={rise(1)}>
                <h2 className="label">Get set up · 1 of 3</h2>
                <ol className="mt-2">
                  <SetupStep n={1} done title="Create an account" sub="Done" />
                  <SetupStep
                    n={2}
                    title="Add your wallets"
                    sub="Cash, bank, e-wallet"
                    href="/more/wallets"
                  />
                  <SetupStep
                    n={3}
                    title="Log your first transaction"
                    sub="Takes about 10 seconds"
                    action
                  />
                </ol>
              </section>
            ) : (
              attention.length > 0 && (
                <section className={`${CARD} overflow-hidden`} style={rise(1)}>
                  <div className="flex items-center justify-between px-4 pb-1.5 pt-3.5">
                    <h2 className="label">Needs attention</h2>
                    <span className="rounded-full bg-warning-100 px-2 py-0.5 text-[12px] font-bold text-warning-600">
                      {attention.length}
                    </span>
                  </div>
                  <ul>
                    {attentionShown.map((row) => (
                      <AttentionItem key={row.key} row={row} />
                    ))}
                  </ul>
                  {attention.length > attentionShown.length && (
                    <Link
                      href="/more/recurring"
                      className="flex min-h-11 items-center justify-between border-t border-[var(--border-subtle)] px-4 text-[13px] font-semibold text-heading no-underline"
                    >
                      See all {attention.length}
                      <ChevronRight size={16} className="text-ink-300" />
                    </Link>
                  )}
                  {readyCount > 0 && (
                    <div className="px-4 pb-4 pt-2">
                      <ReviewDueButton count={readyCount} />
                    </div>
                  )}
                </section>
              )
            )}

            {!isNewUser && couponsDue.length > 0 && (
              <div style={rise(1)}>
                <CouponDueCard
                  items={couponsDue.map((c) => ({
                    name: c.name,
                    due: c.due,
                    dueLabel: formatDateShort(c.due),
                    overdue: c.due < today,
                    amount: c.amount,
                  }))}
                />
              </div>
            )}

            {/* --- Spent today ----------------------------------------- */}
            {!isNewUser && (
              <section className={`${CARD} p-4`} style={rise(2)}>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h2 className="label">{day === today ? "Spent today" : "Spent this day"}</h2>
                    <div className="font-display text-[26px] font-extrabold leading-tight text-ink-900 tabular-nums">
                      {formatRupiah(daySpend)}
                    </div>
                  </div>
                  {dayIncome > 0 && (
                    <span className="text-[13px] font-semibold text-positive-600 tabular-nums">
                      +{formatRupiah(dayIncome)} in
                    </span>
                  )}
                </div>

                {dailyRows.length > 0 && (
                  <>
                    <RingGrid rows={dailyRows.slice(0, 3)} />
                    {dailyRows.length > 3 && (
                      <details className="mt-2">
                        <summary className="flex min-h-9 items-center justify-between text-[13px] font-semibold text-heading">
                          Show {dailyRows.length - 3} more
                          <span className="chevron text-ink-300">
                            <ChevronRight size={16} />
                          </span>
                        </summary>
                        <RingGrid rows={dailyRows.slice(3)} />
                      </details>
                    )}
                  </>
                )}

                <Link
                  href={`/history?d=${day}`}
                  className="mt-3 flex min-h-11 items-center justify-between border-t border-[var(--border-subtle)] text-[13px] font-semibold text-heading no-underline"
                >
                  {dayExpenseTxns.length > 0
                    ? `See ${dayExpenseTxns.length} transaction${dayExpenseTxns.length === 1 ? "" : "s"} ${day === today ? "today" : "this day"}`
                    : "Nothing spent on this day"}
                  <ChevronRight size={16} className="text-ink-300" />
                </Link>
              </section>
            )}

            {/* --- Month: left to spend -------------------------------- */}
            {isNewUser ? (
              <section className={`${CARD} px-5 py-8 text-center`} style={rise(3)}>
                <LineChart size={28} className="mx-auto text-forest-300" />
                <h2 className="mt-2 font-display text-[18px] font-extrabold text-ink-900">
                  Your month will show up here
                </h2>
                <p className="mt-1 text-[13px] text-ink-500">
                  Spending, budgets and a breakdown appear after your first transactions.
                </p>
                <Link
                  href="/more/budgets"
                  className="mt-3 inline-block text-[13px] font-semibold text-heading"
                >
                  Set budgets →
                </Link>
              </section>
            ) : limitsTotal <= 0 ? (
              <section className={`${CARD} p-4`} style={rise(3)}>
                <h2 className="label">{monthLabel} · left to spend</h2>
                <p className="mt-1 text-[13px] text-ink-500">
                  No expense limits yet.{" "}
                  <Link href="/more/budgets" className="font-semibold text-heading">
                    Set expense limits
                  </Link>
                </p>
              </section>
            ) : (
              <section className={`${CARD} p-4`} style={rise(3)}>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="label">
                    {monthLabel} · {leftToSpend < 0 ? "over limits" : "left to spend"}
                  </h2>
                  {isCurrentMonth && (
                    <span className="shrink-0 rounded-full bg-positive-100 px-2 py-0.5 text-[11px] font-bold text-positive-600">
                      Day {dayOfMonth} of {daysInMonth}
                    </span>
                  )}
                </div>
                <div
                  className={`font-display text-[26px] font-extrabold leading-tight tabular-nums ${
                    leftToSpend < 0 ? "text-negative-600" : "text-ink-900"
                  }`}
                >
                  {formatRupiah(leftToSpend)}
                </div>

                <div
                  className="mt-3 h-2.5 overflow-hidden rounded-full bg-cream-200"
                  role="img"
                  aria-label={`${Math.round(spentPctOfLimits)}% of limits spent`}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, spentPctOfLimits)}%`,
                      background:
                        spentPctOfLimits > 100
                          ? "var(--color-negative-500)"
                          : "var(--color-series-1)",
                      transition: "width 340ms var(--ease-standard)",
                    }}
                  />
                </div>

                <dl
                  className={`mt-3 grid gap-2 ${isCurrentMonth ? "grid-cols-3" : "grid-cols-2"}`}
                >
                  <Legend label="Limits" value={formatRupiahShort(limitsTotal)} />
                  <Legend
                    label="Spent"
                    value={formatRupiahShort(limitsSpent)}
                    tone="text-negative-600"
                  />
                  {isCurrentMonth && (
                    <Legend
                      label="Per day left"
                      value={perDayLeft != null ? formatRupiahShort(perDayLeft) : "–"}
                    />
                  )}
                </dl>
              </section>
            )}

            {/* --- Expense limits (needs-attention rows only) ----------- */}
            {!isNewUser && limitsTotal > 0 && (
              <div style={rise(4)}>
                <BudgetCard card={expenseCard} monthKey={monthKey} />
              </div>
            )}

            {/* --- Where it went --------------------------------------- */}
            {!isNewUser && (
              <WhereItWent
                slices={slices}
                total={monthExpense}
                title={`Where it went · ${monthLabel}`}
              />
            )}
          </div>
        }
        installments={
          <InstallmentsTab
            monthKey={monthKey}
            items={paylaterItems}
            payments={paylaterPayments}
            providers={providers}
          />
        }
        savingInvestment={
          <SavingInvestmentTab
            monthKey={monthKey}
            targets={stockTargets}
            trades={stockTrades}
            savingsBuckets={savingsBuckets}
            avgBuy={avgBuy}
            monthTxns={monthTxns}
            catById={catById}
            savingCard={savingCard}
          />
        }
      />
    </div>
  );
}

// ===========================================================================
// Pieces
// ===========================================================================

type AttentionTone = "warning" | "over" | "overdue" | "due";

interface AttentionRow {
  key: string;
  href: string;
  tone: AttentionTone;
  title: string;
  sub: React.ReactNode;
  amount?: string;
  amountClass?: string;
}

const TILE: Record<AttentionTone, string> = {
  warning: "bg-warning-100 text-warning-600",
  over: "bg-negative-100 text-negative-600",
  overdue: "bg-warning-100 text-warning-600",
  due: "bg-lime-200 text-on-lime",
};

function dueRow(item: RecurringItem, today: string, tone: "overdue" | "due"): AttentionRow {
  const isIncome = item.category.kind === "income";
  const dayDiff = Math.round(
    (Date.parse(item.next_due) - Date.parse(today)) / 86_400_000
  );
  return {
    key: `due-${item.id}`,
    href: "/more/recurring",
    tone,
    title: item.description || item.category.name,
    sub:
      tone === "overdue" ? (
        <span className="text-negative-600">
          Overdue since {formatDateShort(item.next_due)}
        </span>
      ) : item.next_due === today ? (
        "Due today"
      ) : (
        `Due ${formatDateShort(item.next_due)} · in ${dayDiff} day${dayDiff === 1 ? "" : "s"}`
      ),
    amount: `${isIncome ? "+" : ""}${formatRupiah(item.amount)}`,
    amountClass: isIncome ? "text-positive-600" : "text-ink-900",
  };
}

function AttentionItem({ row }: { row: AttentionRow }) {
  const Icon = row.tone === "due" || row.tone === "overdue" ? Calendar : AlertCircle;
  return (
    <li className="border-t border-[var(--border-subtle)]">
      <Link href={row.href} className="flex items-center gap-3 px-4 py-[11px] no-underline">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${TILE[row.tone]}`}
        >
          <Icon size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-ink-900">
            {row.title}
          </span>
          <span className="block text-[12px] text-ink-500">{row.sub}</span>
        </span>
        {row.amount ? (
          <span
            className={`shrink-0 text-[14px] font-bold tabular-nums ${row.amountClass ?? "text-ink-900"}`}
          >
            {row.amount}
          </span>
        ) : (
          <ChevronRight size={16} className="shrink-0 text-ink-300" />
        )}
      </Link>
    </li>
  );
}

function SetupStep({
  n,
  title,
  sub,
  done,
  href,
  action,
}: {
  n: number;
  title: string;
  sub: string;
  done?: boolean;
  href?: string;
  action?: boolean;
}) {
  const inner = (
    <>
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${
          done ? "bg-hero text-white" : "bg-cream-200 text-ink-700"
        }`}
      >
        {done ? <Check size={14} /> : n}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[14px] font-semibold text-ink-900">{title}</span>
        <span className="block text-[12px] text-ink-500">{sub}</span>
      </span>
      {!done && <ChevronRight size={16} className="shrink-0 text-ink-300" />}
    </>
  );
  const cls =
    "flex min-h-14 w-full items-center gap-3 border-t border-[var(--border-subtle)] py-2 no-underline first:border-t-0";
  return (
    <li>
      {href ? (
        <Link href={href} className={cls}>
          {inner}
        </Link>
      ) : action ? (
        <OpenAddButton className={cls}>{inner}</OpenAddButton>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}

function RingGrid({
  rows,
}: {
  rows: { category: Category; budget: number; spent: number; pct: number }[];
}) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-2">
      {rows.map((row) => (
        <div
          key={row.category.id}
          className="flex flex-col items-center rounded-[16px] bg-cream-100 px-1.5 pb-2.5 pt-3 text-center"
        >
          <ProgressRing pct={row.pct} size={52} stroke={6} percentSign />
          <span className="mt-1.5 block w-full truncate text-[12px] font-semibold text-ink-900">
            {row.category.name}
          </span>
          <span className="block w-full truncate text-[11px] text-ink-500 tabular-nums">
            {row.budget > 0
              ? remainingLabel(row.spent, row.budget)
              : `${formatRupiah(row.spent)} spent`}
          </span>
        </div>
      ))}
    </div>
  );
}

function Legend({
  label,
  value,
  tone = "text-ink-900",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div>
      <dt className="text-[11px] text-ink-500">{label}</dt>
      <dd className={`text-[14px] font-bold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

async function InstallmentsTab({
  monthKey,
  items,
  payments,
  providers,
}: {
  monthKey: string;
  items: Awaited<ReturnType<typeof getPaylaterItems>>;
  payments: Awaited<ReturnType<typeof getPaylaterPayments>>;
  providers: Awaited<ReturnType<typeof getPaylaterProviders>>;
}) {
  const active = items.filter((item) => itemActiveIn(item, monthKey));
  const thisMonth = payments.filter((p) => p.month === monthKey);
  const paidIds = new Set(thisMonth.map((p) => p.item_id));
  // A payment can book a different figure from the schedule, so paid rows read the ledger.
  const booked = await getPaylaterBookedAmounts(
    thisMonth
      .map((p) => p.expense_txn_id)
      .filter((id): id is number => id != null)
  );
  const paidAmount = new Map(
    thisMonth.map((p) => [
      p.item_id,
      p.expense_txn_id != null ? booked.get(p.expense_txn_id) : undefined,
    ])
  );
  const amountOf = (item: (typeof items)[number]) =>
    paidAmount.get(item.id) ?? item.monthly_amount;

  // Group by provider in provider sort order; anything unassigned trails in "Other".
  const groups = providers.map((provider) => ({
    name: provider.name,
    items: active.filter((item) => item.provider_id === provider.id),
  }));
  const orphans = active.filter(
    (item) =>
      item.provider_id == null ||
      !providers.some((p) => p.id === item.provider_id)
  );
  if (orphans.length > 0) groups.push({ name: "Other", items: orphans });

  const populated = groups.filter((g) => g.items.length > 0);

  if (populated.length === 0) {
    return (
      <div className="rounded-[var(--radius-card)] bg-surface px-5 py-8 text-center shadow-[var(--shadow-xs)]">
        <p className="text-[14px] text-ink-500">
          No installments running in {formatMonth(monthKey)}.
        </p>
        <Link
          href="/more/paylater"
          className="mt-2 inline-block text-[13px] font-semibold text-heading"
        >
          Manage installments →
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {populated.map((group) => {
        const paid = group.items
          .filter((i) => paidIds.has(i.id))
          .reduce((sum, i) => sum + amountOf(i), 0);
        const owed = group.items
          .filter((i) => !paidIds.has(i.id))
          .reduce((sum, i) => sum + i.monthly_amount, 0);

        return (
          <section key={group.name}>
            <div className="mb-4 flex items-baseline justify-between gap-2">
              <h2 className="label">{group.name}</h2>
              <span className="text-[12px] font-semibold text-ink-500 tabular-nums">
                {formatRupiah(paid)} paid · {formatRupiah(owed)} owed
              </span>
            </div>

            <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
              {group.items.map((item, i) => (
                <div
                  key={item.id}
                  className={`flex items-center gap-3 px-4 py-3 ${
                    i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink-900">
                      {item.item}
                    </span>
                    <span className="block text-[13px] text-ink-500">
                      {paidIds.has(item.id) ? "Paid" : "Due"}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 text-[15px] font-bold tabular-nums ${
                      paidIds.has(item.id) ? "text-ink-300" : "text-ink-900"
                    }`}
                  >
                    {formatRupiah(amountOf(item))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      <Link
        href={`/more/paylater?m=${monthKey}`}
        className="btn btn-outline w-full no-underline"
      >
        Pay and manage installments
      </Link>
    </div>
  );
}

function SavingInvestmentTab({
  monthKey,
  targets,
  trades,
  savingsBuckets,
  avgBuy,
  monthTxns,
  catById,
  savingCard,
}: {
  monthKey: string;
  targets: Awaited<ReturnType<typeof getStockTargetsForMonth>>;
  trades: Awaited<ReturnType<typeof getStockTrades>>;
  savingsBuckets: Awaited<ReturnType<typeof getSavingsBuckets>>;
  avgBuy: Map<string, number>;
  monthTxns: Transaction[];
  catById: Map<number, Category>;
  savingCard: BudgetCardData;
}) {
  const monthEnd = endOfMonth(monthKey);

  const boughtThisMonth = new Map<string, number>();
  for (const trade of trades) {
    if (trade.side !== "buy") continue;
    if (trade.occurred_on < monthKey || trade.occurred_on > monthEnd) continue;
    boughtThisMonth.set(
      trade.ticker,
      (boughtThisMonth.get(trade.ticker) ?? 0) + trade.lots
    );
  }

  // Net contributions per bucket this month — a withdrawal subtracts.
  const buckets = new Map<
    number,
    { name: string; kind: string; net: number; balance: number }
  >();
  // All-time balance per bucket (contributions minus withdrawals, up to the end of the
  // viewed month): the figure the old /savings page showed.
  const balanceById = new Map(savingsBuckets.map((b) => [b.category_id, b.balance]));
  for (const txn of monthTxns) {
    if (txn.category_id == null) continue;
    if (txn.type !== "saving" && txn.type !== "investment" && txn.type !== "withdrawal") {
      continue;
    }
    const category = catById.get(txn.category_id);
    if (!category) continue;
    if (category.kind !== "saving" && category.kind !== "investment") continue;

    const entry = buckets.get(category.id) ?? {
      name: category.name,
      kind: category.kind,
      net: 0,
      balance: balanceById.get(category.id) ?? 0,
    };
    entry.net += txn.type === "withdrawal" ? -txn.amount : txn.amount;
    buckets.set(category.id, entry);
  }

  // A bucket with money in it stays listed even when nothing moved this month.
  for (const b of savingsBuckets) {
    if (b.balance === 0 || buckets.has(b.category_id)) continue;
    buckets.set(b.category_id, {
      name: b.name,
      kind: b.kind,
      net: 0,
      balance: b.balance,
    });
  }
  const bucketRows = [...buckets.values()].filter((b) => b.net !== 0 || b.balance !== 0);
  const savedTotal = bucketRows
    .filter((b) => b.kind === "saving")
    .reduce((sum, b) => sum + b.balance, 0);
  const investedTotal = bucketRows
    .filter((b) => b.kind === "investment")
    .reduce((sum, b) => sum + b.balance, 0);
  const saved = bucketRows
    .filter((b) => b.kind === "saving")
    .reduce((sum, b) => sum + b.net, 0);
  const invested = bucketRows
    .filter((b) => b.kind === "investment")
    .reduce((sum, b) => sum + b.net, 0);
  const largest = bucketRows.reduce((max, b) => Math.max(max, Math.abs(b.net)), 0);

  return (
    <div className="space-y-5">
      {/* Saving targets moved here from Home. */}
      <section>
        <BudgetCard card={savingCard} monthKey={monthKey} />
      </section>

      <section>
        <h2 className="label mb-4">Stock buy targets · {formatMonth(monthKey)}</h2>
        {targets.length === 0 ? (
          <div className="rounded-[var(--radius-card)] bg-surface px-5 py-6 text-center shadow-[var(--shadow-xs)]">
            <p className="text-[14px] text-ink-500">No buy targets set.</p>
            <Link
              href={`/stocks/targets?m=${monthKey}`}
              className="mt-2 inline-block text-[13px] font-semibold text-heading"
            >
              Set targets →
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {targets.map((target) => {
              const bought = boughtThisMonth.get(target.ticker) ?? 0;
              const pct = target.lots > 0 ? (bought / target.lots) * 100 : 0;
              const perLot =
                target.price != null
                  ? target.price * LOT_SIZE
                  : (avgBuy.get(target.ticker) ?? null);

              return (
                <div
                  key={target.ticker}
                  className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[15px] font-semibold text-ink-900">
                      {target.ticker}
                      {pct >= 100 && <span className="badge ml-2">✓ met</span>}
                    </span>
                    <span className="text-[13px] text-ink-500 tabular-nums">
                      {bought} / {target.lots} lot{target.lots === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream-200">
                    <div
                      className="h-full rounded-full bg-series-1"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>

                  {perLot != null && (
                    <div className="mt-2 text-[13px] text-ink-500 tabular-nums">
                      ≈ {formatRupiah(Math.round(perLot * target.lots))}/mo
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="label mb-4">
          Set aside · {monthName(parseInt(monthKey.slice(5, 7), 10))}
        </h2>
        <p className="-mt-2 mb-3 text-[13px] text-ink-500">
          Money you have set aside is held outside your wallet net worth: moving
          money into a bucket takes it out, and withdrawing puts it back.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: "Saved", value: saved, total: savedTotal },
            { label: "Invested", value: invested, total: investedTotal },
          ].map((cell) => (
            <div
              key={cell.label}
              className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]"
            >
              <div className="label">{cell.label}</div>
              <div className="mt-0.5 font-display text-[18px] font-bold text-ink-900 tabular-nums">
                {formatRupiah(cell.value)}
              </div>
              <div className="mt-0.5 text-[12px] text-ink-500 tabular-nums">
                {formatRupiah(cell.total)} so far
              </div>
            </div>
          ))}
        </div>

        {bucketRows.length > 0 && (
          <div className="mt-2 space-y-2">
            {bucketRows
              .sort((a, b) => b.net - a.net)
              .map((bucket) => (
                <div
                  key={bucket.name}
                  className="rounded-[var(--radius-card)] bg-surface p-3 shadow-[var(--shadow-xs)]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[14px] font-medium text-ink-900">
                      {bucket.name}
                    </span>
                    <span className="shrink-0 text-[14px] font-semibold text-ink-900 tabular-nums">
                      {formatRupiah(bucket.net)}
                    </span>
                  </div>
                  <div className="text-[12px] text-ink-500 tabular-nums">
                    Saved so far {formatRupiah(bucket.balance)}
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cream-200">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${largest > 0 ? (Math.abs(bucket.net) / largest) * 100 : 0}%`,
                        background:
                          bucket.kind === "saving"
                            ? "var(--color-info-500)"
                            : "var(--color-series-1)",
                      }}
                    />
                  </div>
                </div>
              ))}
          </div>
        )}

        {bucketRows.length === 0 && (
          <p className="mt-2 rounded-[var(--radius-card)] bg-surface px-5 py-6 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
            Nothing set aside this month.
          </p>
        )}
      </section>
    </div>
  );
}
