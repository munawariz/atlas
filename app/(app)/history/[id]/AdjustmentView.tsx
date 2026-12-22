import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import { adjustmentSide } from "@/lib/adjustment";
import { formatDateShort, formatRupiah } from "@/lib/format";
import type { Transaction, Wallet } from "@/lib/types";
import { deleteTransaction } from "../actions";

/**
 * A "Match real balance" adjustment has nothing to edit: one wallet, one amount, booked from
 * the Wallets page. If it was a mistake, delete it and match the balance again.
 */
export default function AdjustmentView({
  transaction,
  wallets,
}: {
  transaction: Transaction;
  wallets: Wallet[];
}) {
  const { walletId, direction } = adjustmentSide(transaction);
  const wallet = wallets.find((w) => w.id === walletId);
  const remove = deleteTransaction.bind(null, transaction.id);

  return (
    <div className="space-y-5 privacy-scope">
      <div className="space-y-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]">
        <Row label="Wallet" value={wallet?.name ?? "Deleted wallet"} />
        <Row label="Date" value={formatDateShort(transaction.occurred_on)} />
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[14px] text-ink-500">Adjustment</span>
          <span
            className={`font-display text-[20px] font-bold tabular-nums ${
              direction > 0 ? "text-positive-600" : "text-negative-600"
            }`}
          >
            {direction > 0 ? "+" : ""}
            {formatRupiah(direction * transaction.amount)}
          </span>
        </div>
      </div>

      <p className="text-[13px] text-ink-500">
        Booked by Match real balance. It counts toward the wallet balance and net worth,
        and nowhere else: not in budgets, spending or income.
      </p>

      <ConfirmDeleteButton
        action={remove}
        message="Delete this adjustment? The wallet balance goes back to what it was before."
        variant="block"
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[14px] text-ink-500">{label}</span>
      <span className="text-[15px] font-semibold text-ink-900">{value}</span>
    </div>
  );
}
