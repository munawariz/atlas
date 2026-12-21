import type { Transaction } from "./types";

/**
 * A balance adjustment: the one-line correction "Match real balance" books when a wallet's
 * Atlas figure and the real one disagree.
 *
 * Stored as a ONE-SIDED `transfer` row: money arrives in the wallet (dest set, source null) or
 * leaves it (source set, dest null), and the description is exactly `ADJUSTMENT_NOTE`. No new
 * transaction type and no flag column, so no migration: the balance trigger already moves just
 * the wallet that is set, and every query that leaves transfers out of flows, budgets,
 * category totals and "where it went" leaves adjustments out for free.
 *
 * The three tests together are what make it an adjustment. A transfer whose wallet was deleted
 * (`on delete set null`) is also one-sided but has no such description, so it stays an
 * ordinary transfer.
 */
export const ADJUSTMENT_NOTE = "Adjustment";

type AdjustmentShape = Pick<
  Transaction,
  "type" | "description" | "source_wallet_id" | "dest_wallet_id"
>;

export function isAdjustment(txn: AdjustmentShape): boolean {
  return (
    txn.type === "transfer" &&
    txn.description === ADJUSTMENT_NOTE &&
    (txn.source_wallet_id == null) !== (txn.dest_wallet_id == null)
  );
}

/** The wallet an adjustment belongs to, and which way it moved it. */
export function adjustmentSide(txn: AdjustmentShape): {
  walletId: number | null;
  direction: 1 | -1;
} {
  return txn.dest_wallet_id != null
    ? { walletId: txn.dest_wallet_id, direction: 1 }
    : { walletId: txn.source_wallet_id, direction: -1 };
}

/**
 * How one row moved one wallet, signed. The balance rule (ATLAS.md §3.3) read for a single
 * wallet; it agrees with `bumpWallet`.
 */
export function walletEffect(
  txn: Pick<Transaction, "type" | "amount" | "source_wallet_id" | "dest_wallet_id">,
  walletId: number
): number {
  if (txn.type === "income" || txn.type === "withdrawal") {
    return txn.dest_wallet_id === walletId ? txn.amount : 0;
  }
  if (txn.type === "transfer") {
    return (
      (txn.dest_wallet_id === walletId ? txn.amount : 0) -
      (txn.source_wallet_id === walletId ? txn.amount : 0)
    );
  }
  return txn.source_wallet_id === walletId ? -txn.amount : 0;
}
