import "server-only";

import {
  getCategories,
  getLoanCollections,
  getLoanPayments,
  getLoans,
  getOpeningBalances,
  getOpeningMonth,
  getPaylaterItems,
  getPaylaterPayments,
  getPaylaterProviders,
  getAllTransactions,
} from "./data";
import { getCreditCards } from "./creditCards";
import { cryptoPositions, getCryptoTrades } from "./crypto";
import { etfBook, getEtfTrades } from "./etf";
import { forexAvgCost, getForexAccounts, getForexTransactions } from "./forex";
import { getStockTrades, stockPositions } from "./stocks";
import { getSettings, mappedCategoryId } from "./settings";
import { loanMeta } from "./loans";
import { supabaseServer, isMissingTable } from "./supabaseServer";
import { todayISO } from "./format";
import type { ReviewInput } from "./review";

async function allRows<T>(table: "recurring_budgets" | "budgets", columns: string): Promise<T[]> {
  const { data, error } = await supabaseServer().from(table).select(columns);
  if (error && !isMissingTable(error)) throw error;
  return (data ?? []) as T[];
}

/** Everything lib/review.ts needs, read once. */
export async function getReviewInput(): Promise<ReviewInput> {
  const [
    openingMonth,
    opening,
    txns,
    categories,
    providers,
    items,
    itemPayments,
    loans,
    loanPayments,
    collections,
    cards,
    stockTrades,
    cryptoTrades,
    etfTrades,
    forexAccounts,
    forexTxns,
    settings,
    budgetRules,
    budgetOverrides,
  ] = await Promise.all([
    getOpeningMonth(),
    getOpeningBalances(),
    getAllTransactions(),
    getCategories(true),
    getPaylaterProviders(true),
    getPaylaterItems(),
    getPaylaterPayments(),
    getLoans(),
    getLoanPayments(),
    getLoanCollections(),
    getCreditCards(),
    getStockTrades(),
    getCryptoTrades(),
    getEtfTrades(),
    getForexAccounts(),
    getForexTransactions(),
    getSettings(),
    allRows<ReviewInput["budgetRules"][number]>("recurring_budgets", "category_id, amount, effective_from"),
    allRows<ReviewInput["budgetOverrides"][number]>("budgets", "category_id, amount, month"),
  ]);

  const today = todayISO();
  const mapped = (...keys: string[]) =>
    keys
      .map((key) => mappedCategoryId(settings, categories, key))
      .filter((id): id is number => id !== null);

  const holdingsAt = (date: string): number => {
    const upTo = <T extends { occurred_on: string }>(rows: T[]) =>
      rows.filter((r) => r.occurred_on <= date);
    let total = 0;

    for (const p of stockPositions(upTo(stockTrades)).values()) total += p.costBasis;
    for (const p of cryptoPositions(upTo(cryptoTrades)).values()) total += p.costBasis;

    for (const accountId of new Set(etfTrades.map((t) => t.account_id))) {
      const book = etfBook(upTo(etfTrades.filter((t) => t.account_id === accountId)));
      total += book.cashIdr;
      for (const p of book.positions.values()) total += p.costIdr;
    }

    // Foreign currency: units held on the day at their average rupiah cost.
    for (const account of forexAccounts) {
      const moves = forexTxns.filter((t) => t.account_id === account.id);
      const units =
        date >= today
          ? account.units
          : upTo(moves).reduce((sum, t) => sum + (t.direction === "buy" ? t.units : -t.units), 0);
      if (units > 0) total += forexAvgCost(upTo(moves)) * units;
    }
    return total;
  };

  return {
    today,
    openingMonth,
    opening,
    txns,
    cardWalletIds: cards.map((c) => c.wallet_id),
    categories,
    providers,
    items,
    itemPayments,
    loans,
    loanPayments,
    collections,
    lentItemIds: loans
      .map((l) => loanMeta(settings, l.id)?.itemId)
      .filter((id): id is number => typeof id === "number"),
    forexTxnIds: forexTxns
      .flatMap((t) => [t.txn_id, t.pl_txn_id])
      .filter((id): id is number => id !== null),
    unlinkedForexBuys: forexTxns.filter((t) => t.direction === "buy" && t.txn_id === null),
    moduleCategoryIds: mapped("cat_stock", "cat_crypto", "cat_etf", "cat_forex"),
    collectionCategoryId: mapped("cat_loan")[0] ?? null,
    lossCategoryIds: mapped("cat_stock_loss", "cat_forex_loss", "cat_crypto_loss", "cat_etf_loss"),
    lendingCategoryIds: categories
      .filter((c) => c.kind === "expense" && c.name.trim().toLowerCase() === "lending")
      .map((c) => c.id),
    holdingsAt,
    budgetRules: budgetRules.map((r) => ({ ...r, amount: Number(r.amount) })),
    budgetOverrides: budgetOverrides.map((r) => ({ ...r, amount: Number(r.amount) })),
  };
}
