import "server-only";

import {
  getBudgetsForMonth,
  getCategories,
  getMonthTransactions,
  prevMonthKey,
} from "./data";
import { getSettings } from "./settings";
import { installmentAutoBudgets, loanAutoBudget } from "./autoBudget";
import {
  LOT_SIZE,
  getAverageBuyPerLot,
  getStockPortfolio,
  getStockTargetsForMonth,
  targetControls,
} from "./stocks";
import type { BudgetPeriod, CategoryKind, Transaction } from "./types";

/** One typed (editable) category budget, with what actually happened around it. */
export interface PlanLine {
  id: number;
  name: string;
  kind: CategoryKind;
  period: BudgetPeriod;
  /** The stored amount, at its own cadence. 0 means not set. */
  amount: number;
  source: "month" | "rule" | "none";
  /** What the category actually did last month. */
  lastMonth: number;
  /** What it has done so far in the viewed month. */
  thisMonth: number;
}

/** A derived row: an installment category, unassigned installments, or loan collection. */
export interface AutoItem {
  key: string;
  label: string;
  amount: number;
  note: string;
  /** "in" is money expected (loan collection); "out" is money owed (installments). */
  direction: "in" | "out";
  kind: CategoryKind;
}

export interface InvestmentLine {
  ticker: string;
  amount: number;
  note: string;
  /** Held off by the user: still reserved in the totals, but listed on its own Waiting line. */
  waiting: boolean;
}

export interface PlanData {
  monthKey: string;
  previousMonth: string;
  lines: PlanLine[];
  autoItems: AutoItem[];
  /** Installments owed less loan collection expected: what the derived rows take from the plan. */
  autoNet: number;
  investmentLines: InvestmentLine[];
  investmentTotal: number;
  /** Stock targets with no price to value them by. Reported, never guessed at. */
  unpricedTargets: string[];
}

/**
 * Net actual per category: what the category's own transactions add up to. A `withdrawal` takes
 * money back out of saving or investment, so it counts against the category (same rule as the
 * dashboard and the old Budgets page).
 */
function actuals(txns: Transaction[]): Map<number, number> {
  const totals = new Map<number, number>();
  for (const txn of txns) {
    if (txn.category_id == null || txn.type === "transfer") continue;
    const signed = txn.type === "withdrawal" ? -txn.amount : txn.amount;
    totals.set(txn.category_id, (totals.get(txn.category_id) ?? 0) + signed);
  }
  return totals;
}

/**
 * Everything Budgets and Expected cashflow need, loaded once so both pages are built from the
 * same rows and can only ever agree.
 */
export async function getPlanData(monthKey: string): Promise<PlanData> {
  const previousMonth = prevMonthKey(monthKey);

  const [
    categories,
    budgets,
    loanAuto,
    installmentAuto,
    targets,
    portfolio,
    avgBuy,
    thisTxns,
    lastTxns,
    settings,
  ] = await Promise.all([
    getCategories(),
    getBudgetsForMonth(monthKey),
    loanAutoBudget(monthKey),
    installmentAutoBudgets(monthKey),
    getStockTargetsForMonth(monthKey),
    getStockPortfolio(),
    getAverageBuyPerLot(),
    getMonthTransactions(monthKey),
    getMonthTransactions(previousMonth),
    getSettings(),
  ]);

  const lastActual = actuals(lastTxns);
  const thisActual = actuals(thisTxns);

  const autoCategoryIds = new Set<number>(installmentAuto.byCategory.keys());
  if (loanAuto) autoCategoryIds.add(loanAuto.category_id);

  const lines: PlanLine[] = categories
    .filter((c) => !autoCategoryIds.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      period: c.period,
      amount: budgets.get(c.id)?.amount ?? 0,
      source: budgets.get(c.id)?.source ?? "none",
      lastMonth: Math.max(0, lastActual.get(c.id) ?? 0),
      thisMonth: Math.max(0, thisActual.get(c.id) ?? 0),
    }));

  const nameOf = new Map(categories.map((c) => [c.id, c.name] as const));
  const autoItems: AutoItem[] = [];
  for (const [categoryId, auto] of installmentAuto.byCategory) {
    autoItems.push({
      key: `inst-${categoryId}`,
      label: nameOf.get(categoryId) ?? "Installments",
      amount: auto.amount,
      note: auto.note,
      direction: "out",
      kind: "expense",
    });
  }
  if (installmentAuto.unassigned.count > 0) {
    const n = installmentAuto.unassigned.count;
    autoItems.push({
      key: "inst-unassigned",
      label: "Installments · no provider",
      amount: installmentAuto.unassigned.amount,
      note: `${n} item${n === 1 ? "" : "s"}`,
      direction: "out",
      kind: "expense",
    });
  }
  if (loanAuto) {
    autoItems.push({
      key: "loan",
      label: nameOf.get(loanAuto.category_id) ?? "Loan collection",
      amount: loanAuto.amount,
      note: loanAuto.note,
      direction: "in",
      kind: "income",
    });
  }

  const autoNet = autoItems.reduce(
    (sum, item) => sum + (item.direction === "out" ? item.amount : -item.amount),
    0
  );

  // Stock buy targets: priced by the target's own price, else the live price of a held ticker,
  // else its all-time average buy. One we cannot price is reported, not guessed at.
  const livePriceOf = new Map(
    portfolio.holdings.map((h) => [h.ticker, h.price] as const)
  );
  const investmentLines: InvestmentLine[] = [];
  const unpricedTargets: string[] = [];
  for (const target of targets) {
    let perLot: number | null = null;
    if (target.price != null) perLot = target.price * LOT_SIZE;
    else {
      const live = livePriceOf.get(target.ticker);
      perLot = live != null ? live * LOT_SIZE : avgBuy.get(target.ticker) ?? null;
    }
    if (perLot == null) {
      unpricedTargets.push(target.ticker);
      continue;
    }
    investmentLines.push({
      ticker: target.ticker,
      amount: Math.round(perLot * target.lots),
      note: `${target.lots} lot${target.lots === 1 ? "" : "s"} planned`,
      waiting: targetControls(settings, target.ticker, monthKey).waiting,
    });
  }

  return {
    monthKey,
    previousMonth,
    lines,
    autoItems,
    autoNet,
    investmentLines,
    investmentTotal: investmentLines.reduce((s, l) => s + l.amount, 0),
    unpricedTargets,
  };
}
