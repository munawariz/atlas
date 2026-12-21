import "server-only";

import { supabaseServer } from "./supabaseServer";
import type { Transaction } from "./types";

/** The newest rows that moved one wallet, for the "Match real balance" sheet. */
export async function getWalletRecentTransactions(
  walletId: number,
  limit = 10
): Promise<Transaction[]> {
  const { data, error } = await supabaseServer()
    .from("transactions")
    .select("*")
    .or(`source_wallet_id.eq.${walletId},dest_wallet_id.eq.${walletId}`)
    .order("occurred_on", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as Transaction[];
}

/** Tables with a nullable `wallet_id` that a delete would silently unlink (0001_init.sql). */
const WALLET_LINKED_TABLES = [
  "recurring_entries",
  "forex_transactions",
  "stock_trades",
  "stock_dividends",
  "bond_trades",
  "crypto_trades",
  "etf_trades",
  "credit_cards",
] as const;

/**
 * How many things still point at a wallet: ledger rows, linked trades and entries, a credit
 * card, and a non-zero opening balance. A wallet may be hard-deleted only at zero; anything
 * else is archive-only, because deleting would unlink real history.
 */
export async function getWalletUsage(walletId: number): Promise<number> {
  const sb = supabaseServer();

  const counts = await Promise.all([
    sb
      .from("transactions")
      .select("*", { count: "exact", head: true })
      .or(`source_wallet_id.eq.${walletId},dest_wallet_id.eq.${walletId}`),
    ...WALLET_LINKED_TABLES.map((table) =>
      sb.from(table).select("*", { count: "exact", head: true }).eq("wallet_id", walletId)
    ),
    sb
      .from("wallet_balances")
      .select("*", { count: "exact", head: true })
      .eq("wallet_id", walletId)
      .neq("balance", 0),
  ]);

  let total = 0;
  for (const result of counts) {
    // A table that has not been migrated in yet cannot hold a reference to this wallet.
    if (result.error && result.error.code !== "42P01" && result.error.code !== "PGRST205") {
      throw result.error;
    }
    total += result.count ?? 0;
  }
  return total;
}
