// The numbers behind the "math strip" on Budgets and Expected cashflow. Pure and client-safe
// (no database import), so the server render and the live-updating client strip run the very
// same arithmetic and the two pages cannot drift apart.

import type { BudgetPeriod, CategoryKind } from "./types";

/**
 * A budget expressed per month. Mirrors `monthlyEquivalent` in lib/data (30.4 days and 4.345
 * weeks are the average month); duplicated here only because lib/data is server-only.
 */
export function monthlyOf(amount: number, period: BudgetPeriod): number {
  switch (period) {
    case "daily":
      return Math.round(amount * 30.4);
    case "weekly":
      return Math.round(amount * 4.345);
    case "yearly":
      return Math.round(amount / 12);
    default:
      return amount;
  }
}

export interface TotalsLine {
  kind: CategoryKind;
  /** Monthly-equivalent amount. */
  monthly: number;
}

export interface PlanTotals {
  /** Planned income from typed targets. */
  income: number;
  /** Net of the derived rows: installments owed, less loan collection expected. */
  auto: number;
  /** Typed expense limits, saving targets and priced investment targets. */
  budgets: number;
  /** income − auto − budgets. Negative means the plan spends more than it earns. */
  net: number;
}

/**
 * @param lines typed category budgets (manual rows only)
 * @param autoNet installments − loan collection (derived rows, not editable)
 * @param investmentTotal priced stock buy targets, which are not category budgets
 */
export function planTotals(
  lines: TotalsLine[],
  autoNet: number,
  investmentTotal: number
): PlanTotals {
  let income = 0;
  let budgets = investmentTotal;
  for (const line of lines) {
    if (line.monthly <= 0) continue;
    if (line.kind === "income") income += line.monthly;
    else budgets += line.monthly;
  }
  return { income, auto: autoNet, budgets, net: income - autoNet - budgets };
}

/** Quick-adjust chips in the edit sheet. Never below zero, rounded to the nearest 1,000. */
export type Adjust = { kind: "add"; by: number } | { kind: "scale"; by: number };

export function adjustAmount(current: number, adjust: Adjust): number {
  const next =
    adjust.kind === "add"
      ? current + adjust.by
      : Math.round((current * adjust.by) / 1000) * 1000;
  return Math.max(0, next);
}
